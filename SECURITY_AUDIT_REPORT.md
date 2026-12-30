# Kalamio Security Audit Report

**Assessment date:** 2026-12-30  
**Scope:** Source code and deployment configuration in this checkout  
**Handling:** Private working report. Do not publish the findings in a public issue.

## Executive summary

The initial source review identified three confirmed vulnerabilities and one constrained real-time spoofing issue. No P0 issue was identified. Remediation for all four findings is now implemented; details and residual risks are recorded in [SECURITY_FIX_REPORT.md](/home/mirsha/Myoffice/open_source/kalamio/SECURITY_FIX_REPORT.md).

The initial review did not modify application source. During remediation, lockfile-pinned dependencies were installed and tests were run. Findings below preserve the original source evidence and include current remediation status.

## Architecture and trust boundaries

- **Browser to API:** React/Vite calls the Express API under `/api/v1`. CORS is origin allowlisted. Most private endpoints verify a JWT; auth endpoints have dedicated limiters.
- **API to MongoDB:** Controllers use Mongoose models. Route schemas validate several high-risk request bodies; controller ownership checks are present on the publication, collection and most message operations reviewed.
- **Browser to object storage:** Authenticated users request presigned S3-compatible PUT URLs. Images are public and served from S3/CDN. The API also proxies owned-bucket images for the cropper.
- **Browser to Socket.IO:** A valid JWT is required at connection. The server joins a personal user room and relays notification/message events there. Client-selected recipients are accepted for typing events without conversation membership checks.
- **API to external destinations:** The public metadata endpoint fetches a caller-selected URL from the API network and returns parsed OpenGraph metadata. This is the main SSRF boundary.
- **Deployment:** Cloud Build injects production settings through Secret Manager references. Docker Compose binds MongoDB, Redis, RustFS and Mailpit to loopback for local development. Both runtime images use non-root users.

Sensitive flows reviewed included JWT issuance and verification, draft retrieval, message send/read, collection visibility, publication ownership, article sanitization/rendering, upload URL generation and image proxying.

## Confirmed vulnerabilities

### KA-001 — Unauthenticated SSRF through URL metadata fetching

- **Remediation status:** Fixed in this checkout. Outbound HTTP(S) requests now validate all DNS answers and pin the connection to a validated public address; redirects are manually revalidated and bounded. The metadata route is rate limited. See [SECURITY_FIX_REPORT.md](/home/mirsha/Myoffice/open_source/kalamio/SECURITY_FIX_REPORT.md#ka-001--url-metadata-ssrf).
- **Severity:** P2 (Medium)
- **CVSS 4.0:** Not scored. Impact depends on which internal HTTP services are reachable from the API deployment and what metadata they return.
- **CWE:** CWE-918 (Server-Side Request Forgery)
- **Affected code:** [metadata.routes.js](/home/mirsha/Myoffice/open_source/kalamio/server/routes/metadata.routes.js:10), [metadata.controller.js](/home/mirsha/Myoffice/open_source/kalamio/server/controllers/metadata.controller.js:68)
- **Entry point:** Public `POST /api/v1/url-metadata`; no authentication or route rate limiter.
- **Source to sink:** `req.body.url` is accepted as any string at controller line 99, then passed to Node `fetch()` at line 72. Redirects are followed at line 80. There is no scheme, hostname, resolved-IP, redirect-target or private-network check. Parsed title/description/image metadata is returned to the caller at lines 117–122.
- **Root cause:** The endpoint assumes user-provided URLs are public web pages and does not constrain the API's outbound request destinations.
- **Prerequisites:** None; an attacker can call the public endpoint. The useful impact requires a reachable internal HTTP service that returns parseable title/OpenGraph metadata.
- **Expected behavior:** Fetch only approved public HTTP(S) destinations, rejecting loopback, private, link-local and reserved addresses, including after redirects.
- **Actual behavior:** The API fetches the supplied URL and follows redirects, then reflects selected metadata fields to the caller.
- **Impact:** An attacker can cause outbound requests from the API network and may read metadata from reachable internal HTTP services. The current output parser limits the data exposed to title and selected meta fields; this is not arbitrary response-body disclosure.
- **Local proof of concept:** With the local API running, start a harmless listener returning an OpenGraph title:

  ```sh
  node -e 'require("http").createServer((req,res)=>{res.end(`<meta property="og:title" content="local-synthetic-service">`)}).listen(43117,"127.0.0.1")'
  ```

  In a second terminal, call the unauthenticated API:

  ```sh
  curl -sS http://localhost:8080/api/v1/url-metadata \
    -H 'Content-Type: application/json' \
    --data '{"url":"http://127.0.0.1:43117/internal-test"}'
  ```

  Expected from the vulnerable source path: a JSON response with `title` equal to `local-synthetic-service`. This proof was **not executed here** because the sandbox denied opening a loopback listener. Do not point the proof at a production API or real internal service.
- **Recommended fix:** Parse and validate URLs, allow only HTTP(S), resolve and reject non-public addresses, pin/validate the resolved destination for the request, and disable automatic redirects or revalidate each redirect. Add a public-endpoint rate limit and response-size/read timeout handling.
- **Regression test recommendation:** Use a local synthetic HTTP server and assert that loopback/private destinations and redirects to them are rejected while a public test URL remains supported.
- **Confidence:** High for the SSRF behavior; medium for sensitive-data impact because deployment reachability was not tested.

### KA-002 — Broken object-level authorization in message read receipts

- **Remediation status:** Fixed in this checkout. The handler authorizes conversation membership before writes or socket emissions, and the route validates conversation IDs. See [SECURITY_FIX_REPORT.md](/home/mirsha/Myoffice/open_source/kalamio/SECURITY_FIX_REPORT.md#ka-002--message-read-receipt-authorization).
- **Severity:** P2 (Medium)
- **CVSS 4.0:** Not scored. The impact is limited to message read state and false read receipts; the attacker needs an authenticated account and a conversation ID.
- **CWE:** CWE-639 (Authorization Bypass Through User-Controlled Key), CWE-862 (Missing Authorization)
- **Affected code:** [message.routes.js](/home/mirsha/Myoffice/open_source/kalamio/server/routes/message.routes.js:26), [message.controller.js](/home/mirsha/Myoffice/open_source/kalamio/server/controllers/message.controller.js:332)
- **Entry point:** Authenticated `POST /api/v1/messages/mark-read`.
- **Source to sink:** The handler accepts `conversation_id` from the request body (line 335). It updates every unread message in that conversation whose sender differs from the caller (lines 342–345), resets the caller's unread counter on the conversation (lines 348–350), and can emit a `messages_read` event to a real participant (lines 353–363). It never verifies that the caller belongs to the conversation. The route's `verifyJWT` only proves identity, not membership.
- **Root cause:** Authorization is missing before the write and event emission.
- **Prerequisites:** A valid Kalamio account and a conversation ID belonging to other users. IDs may be obtained through leakage or other exposure; this review did not establish their discoverability to an attacker.
- **Expected behavior:** Reject a caller who is not a participant before changing messages, counters or emitting events.
- **Actual behavior:** The endpoint returns success and changes messages for any supplied conversation ID. Because `sender != caller`, it can mark the actual participants' messages read and emit a misleading read receipt naming the nonparticipant caller.
- **Impact:** Unauthorized cross-user modification of message read state, inaccurate UI/read receipts and state changes to another conversation. Message contents are not returned by this endpoint.
- **Local proof of concept:** In the local seeded setup, create a conversation between accounts A and B with an unread message. Authenticate as account C and submit the known A/B conversation ID:

  ```sh
  curl -i http://localhost:8080/api/v1/messages/mark-read \
    -H 'Authorization: Bearer <account-C-access-token>' \
    -H 'Content-Type: application/json' \
    --data '{"conversation_id":"<account-A-and-B-conversation-id>"}'
  ```

  Expected behavior is 403/404 with no state change. The source path currently returns 200 and applies the update. This proof was not run because no local database/runtime was available in the sandbox.
- **Recommended fix:** Load the conversation with both `_id: conversation_id` and `participants: req.user`; stop with 404/403 if it is absent. Use that authorized document for the update and event recipient. Apply the same ownership check to every conversation mutation.
- **Regression test recommendation:** Mock a conversation that excludes the authenticated user and assert no message update, conversation update or socket emission occurs; retain a participant success test.
- **Confidence:** High.

### KA-003 — Presigned uploads do not enforce the declared 5 MB size limit

- **Remediation status:** Fixed in application code. The API validates an upload size up to 5 MiB and signs that exact `ContentLength`. Provider enforcement against AWS/RustFS remains to be verified outside this sandbox. See [SECURITY_FIX_REPORT.md](/home/mirsha/Myoffice/open_source/kalamio/SECURITY_FIX_REPORT.md#ka-003--upload-size-enforcement).
- **Severity:** P2 (Medium)
- **CVSS 4.0:** Not scored. Abuse requires an authenticated account and the practical impact depends on storage pricing, policy and monitoring.
- **CWE:** CWE-400 (Uncontrolled Resource Consumption)
- **Affected code:** [s3.js](/home/mirsha/Myoffice/open_source/kalamio/server/config/s3.js:34), [upload.controller.js](/home/mirsha/Myoffice/open_source/kalamio/server/controllers/upload.controller.js:12), [upload.routes.js](/home/mirsha/Myoffice/open_source/kalamio/server/routes/upload.routes.js:10)
- **Entry point:** Authenticated `GET /api/v1/get-upload-url?type=image/jpeg`, rate limited to 10 URL requests per minute.
- **Source to sink:** `MAX_FILE_SIZE` is declared at `s3.js:34` but never used. `PutObjectCommand` at lines 42–51 has no `ContentLength`; signing at lines 53–57 supplies no maximum size. The API returns the URL without a size field or later upload proxy/size check. The client-side compression is not an enforcement boundary.
- **Root cause:** A size constant is documented but not included in a server-enforced upload policy. Making `content-length` signable does not provide a maximum when no length value is placed in the signed command.
- **Prerequisites:** An authenticated account that can obtain an upload URL. The upload URL is a bearer capability during its validity window.
- **Expected behavior:** Storage rejects an upload exceeding 5 MB regardless of client behavior.
- **Actual behavior:** The presigned PUT has no configured 5 MB bound; an account can send larger objects directly to storage. The endpoint limiter caps URL minting, not bytes uploaded per URL.
- **Impact:** Authenticated users can consume substantially more public object storage and bandwidth than intended, creating cost and availability pressure. Content-type allowlisting limits the declared MIME type but does not limit object size.
- **Local proof of concept:** Run only against local RustFS from `docker compose` with the example local environment. Obtain a JPEG upload URL using an access token, create a synthetic 6 MB file, and PUT it with the required signed headers. A successful PUT demonstrates the missing cap:

  ```sh
  head -c 6291456 /dev/zero > /tmp/kalamio-upload-6mb.jpg
  # Use the returned uploadURL and the exact Content-Type and Cache-Control headers
  # required by its signature; do not run this against AWS or production storage.
  curl -i -X PUT "$LOCAL_PRESIGNED_URL" \
    -H 'Content-Type: image/jpeg' \
    -H 'Cache-Control: public, max-age=31536000, immutable' \
    --data-binary @/tmp/kalamio-upload-6mb.jpg
  ```

  This upload was not run; no storage writes were performed during the audit.
- **Recommended fix:** Enforce a real byte limit at storage (for example, a signed exact `ContentLength` with a server-chosen limit, or a presigned POST policy with `content-length-range`) and verify the storage provider honors the constraint. Consider short URL expiry and quota/cleanup controls. Do not rely on browser compression.
- **Regression test recommendation:** Against local RustFS, verify a file at the configured limit succeeds and one byte above is rejected. Check the generated signature requires the intended bound.
- **Confidence:** High that the 5 MB limit is not enforced by the shown signing code; medium that the resulting abuse impact reaches P2 in every deployment.

## Potential / constrained findings

### KA-004 — Authenticated users can spoof direct-message typing indicators

- **Remediation status:** Fixed in this checkout. The server authorizes the socket user against the conversation and derives the recipient from its participants; disconnect clears verified typing state. See [SECURITY_FIX_REPORT.md](/home/mirsha/Myoffice/open_source/kalamio/SECURITY_FIX_REPORT.md#ka-004--typing-indicator-spoofing).
- **Severity:** P3 (Low)
- **CVSS 4.0:** Not scored; effect is transient UI deception.
- **CWE:** CWE-862 (Missing Authorization)
- **Affected code:** [socket.js](/home/mirsha/Myoffice/open_source/kalamio/server/config/socket.js:80)
- **Behavior:** JWT authentication protects the socket connection, but `typing` and `stop_typing` accept arbitrary `recipient_id` and `conversation_id` and relay the event without checking that the sender and recipient are participants. A signed-in user can make an arbitrary recipient's open chat display a typing indicator attributed to the attacker.
- **Impact and limits:** This can create nuisance or misleading transient UI state. It does not disclose message contents or grant access to a private room. The UI only shows the state in a matching open conversation.
- **Reproduction:** With a local authenticated socket, emit `typing` using a known conversation ID and another user's ID as `recipient_id`; have that user open the conversation. The source sends the event regardless of membership. Not run in this environment.
- **Recommendation:** Validate conversation membership and derive the recipient from the authorized conversation instead of accepting a recipient ID. Add per-socket event throttling.
- **Confidence:** High for spoofing behavior; low severity due to constrained impact.

## False positives and mitigations verified

- **Stored XSS in article content:** No confirmed path found. Legacy EditorJS strings are passed through `sanitize-html` before persistence in `blog.controller.js:69–85`. TipTap text renders through React; URL-bearing nodes are cleaned by `cleanNodeUrls`, and links use `safeHref`. The `dangerouslySetInnerHTML` sinks reviewed were legacy sanitized content and lowlight-generated code HTML.
- **Private draft disclosure:** `getPost` rejects drafts unless the `draft` flag is set and separately verifies a valid JWT whose user ID matches the draft author.
- **Private collections:** `getCollection` checks owner identity before returning private collections; `getUserCollections` queries only public collections for non-owners.
- **Direct-message content access:** The `getMessages` handler queries conversations by both ID and `participants: user_id`. The `markRead` handler is the exception documented above.
- **Image proxy SSRF:** `image-proxy` calls `keyForOwnedUrl` before fetching, restricting lookup to configured bucket/CDN URL prefixes.
- **Socket authentication and private event rooms:** Socket connections require a verified JWT, and message/notification payloads are delivered to personal user rooms. Public blog rooms carry only blog activity updates; no private data path was found there.
- **MongoDB operator injection:** No confirmed operator injection was found in the examined query paths. Several request schemas constrain input; model queries reviewed generally pass scalar values and controller-owned filters.

## Security hardening recommendations

1. Add destination allowlisting, DNS/IP checks and redirect validation to metadata fetching; rate limit it.
2. Add a participant authorization check to every conversation operation before writes or realtime events.
3. Enforce the upload limit in the storage signature/policy and add per-user storage quotas.
4. Validate and throttle typing events, deriving recipient identity from the conversation.
5. Add regression coverage for the above security boundaries and run dependency vulnerability review in a network-enabled environment.

## Validation and limitations

- Read `README.md`, `CONTRIBUTING.md`, server and frontend routes/controllers/middleware, auth and socket setup, Mongoose schemas, sanitization/rendering paths, upload/proxy code, environment examples, Dockerfiles/Compose and Cloud Build configuration.
- `server/`: `npm test -- --run` passed (43 files, 572 tests). The first restricted attempt failed because Supertest could not bind a local port; the full suite passed when rerun with local socket permission.
- `frontend/`: `npm test -- --run` passed (60 files, 433 tests), `npm run lint` passed with 0 errors and 33 warnings, and `npm run build` passed with Vite chunk warnings.
- A harmless local HTTP listener test for SSRF was blocked by the sandbox with `listen EPERM`; no external or production network calls were made.
- No production configuration, storage writes, production requests or public disclosures were made. No dependencies were added; lockfiles are unchanged.
- `npm ci` reported dependency advisories (3 server and 5 frontend); no dependency upgrade was attempted because it was outside this remediation scope.
- This is a source-driven assessment of the checked-out revision, not a full penetration test. Cloud network reachability and actual S3/RustFS signature enforcement remain unverified. The implemented controls are covered by unit/route tests, while provider-level upload enforcement must be confirmed against each deployed storage provider.
