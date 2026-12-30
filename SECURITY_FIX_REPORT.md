# Security Fix Report

**Date:** 2026-12-30  
**Scope:** Remediation of findings KA-001 through KA-004 in `SECURITY_AUDIT_REPORT.md`

## KA-001 — URL metadata SSRF

- **Original issue:** Public metadata requests could make unrestricted outbound requests and automatically follow redirects.
- **Root cause:** A caller-supplied URL reached Node's global `fetch()` without destination checks.
- **Files changed:** `server/services/safe-http-fetch.js`, `server/services/safe-http-fetch.test.js`, `server/controllers/metadata.controller.js`, `server/routes/metadata.routes.js`.
- **Fix:** Only HTTP/HTTPS on ports 80/443 are accepted. Local names and non-public IPv4/IPv6 destinations are rejected. All DNS answers must be public. The request uses a custom lookup that pins the connection to the address that passed validation, while TLS retains hostname/SNI verification. Redirects are handled manually and revalidated at each hop, with a four-redirect cap. DNS/request timeouts and a 150,000-byte response cap are enforced. Only fixed headers are sent; caller authorization headers are never forwarded. GitHub API previews use the same safe client. The public route now uses the existing API rate limiter.
- **Tests added:** Public destinations, special/private IP ranges, localhost, unsupported schemes/ports, DNS errors, mixed/private DNS answers, redirect to localhost/private IPv4/private IPv6, redirect count, response size and pinned address behavior.
- **Results:** Included in the passing server suite: 43 files, 572 tests. A real loopback network proof was not run because sandbox networking is restricted; the request pinning and redirect logic are covered with injected resolver/request tests.
- **Residual risk:** DNS lookup uses the operating system resolver and cannot cancel the underlying lookup if its own timeout fires. Actual outbound reachability and behavior through production egress controls were not tested. The strict default-port policy can reject legitimate previews hosted on nonstandard ports by design.

## KA-002 — Message read receipt authorization

- **Original issue:** Any authenticated user with a conversation ID could mark messages read and cause a read receipt.
- **Root cause:** The write happened before checking conversation membership.
- **Files changed:** `server/validators/schemas.js`, `server/routes/message.routes.js`, `server/controllers/message.controller.js`, `server/routes/message.read-receipt.test.js`.
- **Fix:** The route validates a 24-character MongoDB ID. The controller first loads the conversation with both its ID and `participants: req.user`; a nonparticipant receives 404 before any write or event. Message updates remain scoped to that authorized conversation and derive the reader from the JWT. The read event recipient is derived from the authorized participant list.
- **Tests added:** Participant success, nonparticipant rejection, unauthenticated request, invalid IDs, ignored client-supplied user ID and a message update filter bound to the authorized conversation.
- **Results:** Included in the passing server suite: 43 files, 572 tests.
- **Residual risk:** The endpoint has no individual message ID; it marks all inbound messages in the authorized conversation read, preserving the current API behavior. Participant conversation IDs remain identifiers, not secrets.

## KA-003 — Upload size enforcement

- **Original issue:** The declared 5 MiB maximum was not used in presigned PUT generation.
- **Root cause:** The API signed a PUT without a content length and did not receive or validate a requested size.
- **Files changed:** `server/config/s3.js`, `server/config/s3.test.js`, `server/controllers/upload.controller.js`, `server/routes/upload.routes.test.js`, `frontend/src/common/aws.jsx`, `frontend/src/common/aws.test.jsx`.
- **Fix:** The browser now supplies the byte size of the final file being sent. The authenticated API accepts only integer sizes from 1 byte through 5 MiB. The presigned `PutObjectCommand` includes that exact `ContentLength` and signs the `content-length` header, so a different-sized PUT fails signature validation. The same flow covers all browser uploads, including raw article attachments. No multipart upload endpoint exists in this repository.
- **Tests added:** Below-limit and exact-limit files, over-limit and malformed sizes, unauthenticated access, MIME allowlist preservation, generated command content length and frontend size parameter.
- **Results:** Included in the passing server suite: 43 files, 572 tests. Frontend suite passed: 60 files, 433 tests.
- **Residual risk:** The storage provider must enforce the signed `Content-Length`; this could not be verified against local RustFS in this sandbox. Deployments should validate provider behavior before release. The URL is a bearer capability and remains reusable until expiry; this fix limits each PUT's size, not the number of PUTs made with a signed URL.

## KA-004 — Typing indicator spoofing

- **Original issue:** A signed-in socket could choose any recipient ID and conversation ID for typing events.
- **Root cause:** Typing events were relayed without a conversation membership lookup.
- **Files changed:** `server/config/socket.js`, `server/config/socket.authorization.test.js`, `frontend/src/components/chat-view.component.jsx`.
- **Fix:** Typing events accept a conversation ID only. The server validates its shape, queries a conversation containing the authenticated socket user, derives the other participant and emits only to that user's room. Unverified or failed lookups do not broadcast. Active typing states are cleared to the verified recipient when the socket disconnects. The browser sends one typing event per typing burst and sends stop events without a recipient ID.
- **Tests added:** Missing socket token, valid JWT identity, authorized event delivery, nonparticipant rejection, forged recipient ignored, invalid ID rejection and disconnect cleanup.
- **Results:** Included in the passing server suite: 43 files, 572 tests. Frontend suite passed: 60 files, 433 tests.
- **Residual risk:** Membership is queried for each typing/stop event, so very high event rates still consume database work. The client now emits once per typing burst, but a malicious authenticated socket can still send repeated events. Consider a per-socket event limiter if telemetry shows abuse.

## Other checks

- `frontend`: `npm run lint` completed with 0 errors and 33 warnings. Warnings are the repository's existing hook dependency and Fast Refresh warnings; no new errors were reported.
- `frontend`: `npm run build` passed. Vite reported existing circular chunk and large chunk warnings.
- No TypeScript check is configured; the project uses JavaScript.
- `npm ci` installed lockfile-pinned dependencies without changing package manifests or lockfiles. npm reported dependency advisories (server: 3; frontend: 5). They were not modified because dependency upgrades are outside these four remediations.
- No production environment, production data or storage endpoint was used. No dependencies were added.
