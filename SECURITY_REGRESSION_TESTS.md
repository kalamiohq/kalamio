# Security Regression Tests

## SSRF protection

`server/services/safe-http-fetch.test.js` tests URL validation and destination pinning without making external requests:

- Public IPv4/IPv6 address acceptance and special/private/reserved address rejection.
- Localhost, local suffixes, metadata IPs, unsupported protocols and unsupported ports.
- DNS failures and mixed public/private DNS answers.
- Pinned address use, so the network request does not resolve the hostname a second time.
- Redirects to localhost, private IPv4 and private IPv6; redirect count limits.
- Oversized response rejection.

The metadata route applies `apiLimiter`. Its GitHub API special path uses the same bounded and pinned HTTP client.

## Read receipt authorization

`server/routes/message.read-receipt.test.js` exercises the route middleware and controller with mocked models:

- Authenticated conversation participant succeeds.
- Nonparticipant receives 404 and causes no message or conversation writes.
- The acting user comes from the JWT; an extra user ID in the body cannot impersonate another participant.
- The message update filter is bound to the authorized conversation.
- Missing authentication is rejected.
- Malformed, object-valued and empty conversation IDs receive 400 before database access.

The endpoint marks all incoming messages in the authorized conversation; it accepts no individual message ID.

## 5 MiB upload size

- `server/routes/upload.routes.test.js` checks authentication, file size below and exactly at the limit, over-limit and malformed sizes, and MIME type allowlisting.
- `server/config/s3.test.js` checks that the presigned PutObject command contains the exact accepted `ContentLength` and that invalid lengths cannot be signed.
- `frontend/src/common/aws.test.jsx` checks the final file byte size is included when the browser asks for its presigned URL.

There is no multipart or API-proxied file upload endpoint in the repository, so no multipart parser or temporary-file cleanup path applies. The actual RustFS/AWS rejection of a changed content length needs provider-level validation outside this sandbox.

## Typing indicator authorization

`server/config/socket.authorization.test.js` checks:

- A socket without a token is rejected and a valid JWT sets the socket user ID.
- Authorized typing is delivered to the other conversation participant.
- Nonparticipants and invalid IDs do not emit.
- A forged `recipient_id` is ignored.
- Disconnect sends stop-typing for every verified active typing state.

## Test results

- Server `npm test -- --run`: **43 test files passed, 572 tests passed**.
- Frontend `npm test -- --run`: **60 test files passed, 433 tests passed**.
- Frontend `npm run lint`: **passed, 0 errors, 33 warnings**.
- Frontend `npm run build`: **passed**, with existing Vite circular chunk and bundle-size warnings.

The first server test attempt ran in the restricted sandbox and failed because Supertest could not bind `0.0.0.0` (`EPERM`). The same full suite was rerun with local socket permission and passed.
