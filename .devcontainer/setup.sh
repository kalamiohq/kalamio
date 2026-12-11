#!/usr/bin/env bash
set -euo pipefail

set_env_var() {
    local file="$1"
    local key="$2"
    local value="$3"
    if grep -q "^${key}=" "$file"; then
        sed -i "s|^${key}=.*|${key}=${value}|" "$file"
    else
        printf '\n%s=%s\n' "$key" "$value" >> "$file"
    fi
}

echo "Waiting for Docker daemon..."
for _ in $(seq 1 60); do
    if docker info >/dev/null 2>&1; then
        break
    fi
    sleep 1
done
docker info >/dev/null 2>&1 || { echo "Docker daemon did not start in time"; exit 1; }

if [ ! -f server/.env ]; then
    cp server/.env.example server/.env
fi
if [ ! -f frontend/.env ]; then
    cp frontend/.env.example frontend/.env
fi

# In GitHub Codespaces (especially browser mode at https://<name>-5173.<domain>),
# Vite proxies /api, /socket.io, and /kalamio-dev on port 5173 so requests stay
# same-origin without requiring public port visibility.
if [ -n "${CODESPACE_NAME:-}" ] && [ -n "${GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN:-}" ]; then
    set_env_var server/.env FRONTEND_URL "https://${CODESPACE_NAME}-5173.${GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN}"
    set_env_var server/.env S3_PUBLIC_ENDPOINT "/"
    set_env_var frontend/.env VITE_SERVER_DOMAIN "/"
fi

npm --prefix server install
npm --prefix frontend install

docker compose up -d

echo "Waiting for MongoDB..."
MONGO_READY=0
for _ in $(seq 1 30); do
    if docker compose exec -T mongo mongosh --quiet --eval "db.runCommand({ ping: 1 })" >/dev/null 2>&1; then
        MONGO_READY=1
        break
    fi
    sleep 2
done
[ "$MONGO_READY" = "1" ] || { echo "MongoDB did not become ready in time"; exit 1; }

STORAGE_INIT_ID="$(docker compose ps -a -q storage-init || true)"
if [ -n "$STORAGE_INIT_ID" ]; then
    echo "Waiting for S3 bucket initialization..."
    INIT_CODE="$(docker wait "$STORAGE_INIT_ID")"
    if [ "$INIT_CODE" != "0" ]; then
        echo "storage-init failed with exit code $INIT_CODE"
        exit 1
    fi
fi

USER_COUNT="$(docker compose exec -T mongo mongosh --quiet kalamio --eval 'db.users.estimatedDocumentCount()' 2>/dev/null || echo 0)"
if [ "${USER_COUNT:-0}" = "0" ]; then
    npm --prefix server run seed
else
    echo "Database already has users (${USER_COUNT}); skipping seed."
fi
