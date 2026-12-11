#!/usr/bin/env bash
set -euo pipefail

is_port_open() {
    node -e "const s=require('net').connect($1,'127.0.0.1',()=>{s.end();process.exit(0)});s.on('error',()=>process.exit(1));" 2>/dev/null
}

for _ in $(seq 1 60); do
    if docker info >/dev/null 2>&1; then
        break
    fi
    sleep 1
done
docker info >/dev/null 2>&1 || { echo "Docker daemon did not start in time"; exit 1; }

docker compose up -d

for _ in $(seq 1 30); do
    if docker compose exec -T mongo mongosh --quiet --eval "db.runCommand({ ping: 1 })" >/dev/null 2>&1; then
        break
    fi
    sleep 2
done

if ! is_port_open 8080; then
    setsid nohup npm --prefix server run dev </dev/null >/tmp/kalamio-server.log 2>&1 &
fi

if ! is_port_open 5173; then
    setsid nohup npm --prefix frontend run dev -- --host </dev/null >/tmp/kalamio-frontend.log 2>&1 &
fi

for _ in $(seq 1 30); do
    if is_port_open 8080 && is_port_open 5173; then
        break
    fi
    sleep 0.5
done
