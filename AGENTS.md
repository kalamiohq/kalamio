# AGENTS.md

Guidance for AI coding agents (Claude Code, Codex, Cursor, GitHub Copilot, Gemini and others) working
on Kalamio. It covers how the repository is laid out, the commands to run, and the rules every pull
request has to meet. [CONTRIBUTING.md](CONTRIBUTING.md) is the full guide for people. If the two ever
disagree, CONTRIBUTING.md wins.

## About Kalamio

Kalamio is an open-source publishing platform for writers and readers, live at
[kalamio.com](https://kalamio.com) and licensed under [AGPL-3.0](LICENSE). Writers publish articles and
short posts (with images or polls), run publications and grow an audience. Readers get feeds, comments,
bookmarks, notifications and direct messages, in light and dark themes, on phones and desktops.

## Before you write code

You're working for a contributor. The pull request is theirs, and they answer for every line of it.

- **Check that the issue is assigned to them.** Contributors claim an issue by commenting on it, wait
  for a maintainer to assign it, and hold one issue at a time. Pull requests for issues that aren't
  assigned to their author may be closed. If it isn't assigned yet, tell them before you start.
- **New features need the `accepted` label.** A feature or a large refactor needs an issue with the
  [`accepted`](https://github.com/kalamiohq/kalamio/labels/accepted) label first. Bug fixes, docs and
  tests don't.
- **Don't act for them on GitHub without asking.** Never post the CLA signing comment: they have to
  read [CLA.md](CLA.md) and sign it themselves. Ask before you claim an issue, post a comment, or open
  or close a pull request, and show them the text first.
- **Commit as them.** Use their name and an email that's linked to their GitHub account. The CLA check
  matches every commit author to a GitHub account and stays pending for an email it can't match. Don't
  add AI co-author trailers (`Co-Authored-By: …`) or "Generated with …" lines to commits or pull
  request descriptions.
- **Keep to one issue per pull request.** If you spot another bug along the way, tell them so they can
  open an issue for it.
- **Tell them what you did:** what you changed, what you ran, and what you couldn't check (for example,
  how it looks on a phone).

## Repository map

| Path | What's there |
|---|---|
| `frontend/` | React 18 + Vite single-page app: Tailwind CSS, TipTap 3 editor, TanStack Query, Socket.IO client |
| `frontend/src/App.jsx` | The route table, and the theme and user contexts |
| `frontend/src/pages/` | One component per route (`*.page.jsx`) |
| `frontend/src/components/` | Shared UI. The editor, its extensions and the AI writing assistant are in `components/editor/` |
| `frontend/src/common/` | API client (`api.js`), query keys, socket, session, SEO and other helpers |
| `frontend/src/hooks/` | TanStack Query hooks in `queries/` and `mutations/`, each exported from its `index.js` |
| `frontend/src/test/` | Test setup and MSW request handlers |
| `frontend/nginx.conf` | The web server config used in production: app routes, headers, API proxy |
| `server/` | Node.js + Express 4 REST API with MongoDB (Mongoose) and Socket.IO. Every route is under `/api/v1` |
| `server/routes/`, `server/controllers/` | URL → handler mapping, and the handlers |
| `server/services/` | Email, tokens, sign-in codes, and the AI assistant (`services/ai/`) |
| `server/Schema/` | Mongoose models |
| `server/validators/schemas.js` | Zod request schemas |
| `server/middleware/` | Auth, rate limits, caching, validation, error handling |
| `server/config/` | Database, S3, Redis, Socket.IO, logging, required environment variables |
| `server/scripts/` | The seed script and one-off maintenance scripts |
| `brand/` | Logo, icons and brand rules ([brand/README.md](brand/README.md)) |
| `docs/self-hosting.md` | How to run Kalamio on your own servers |
| `.github/` | CI workflows, the CLA and pull request checks, issue and pull request templates |
| `cloudbuild-*.yaml`, `.cloudbuild/` | Kalamio's own deploy pipeline |

Articles and short posts share one Mongoose model, `Post` (`server/Schema/Post.js`), with two
discriminators on `type`: `blog` for articles (`Blog.js`) and `text_post` for short posts and polls
(`TextPost.js`). That's why code and URLs say "blog" (`/blog/:blog_id`). `blog_id` is an article's URL
slug and `_id` is its MongoDB id, so check which one an endpoint expects.

## Setup and commands

You need Node.js 22 (see `.nvmrc`) and Docker. Docker Compose runs MongoDB, Redis, S3-compatible storage
and an email inbox locally, so no cloud accounts are needed.

```bash
docker compose up -d                    # MongoDB, Redis, storage (RustFS), email inbox (Mailpit)
cp server/.env.example server/.env      # the examples work with the local services
cp frontend/.env.example frontend/.env
cd server && npm install && npm run seed && cd ..
cd frontend && npm install && cd ..
```

Run the API (`cd server && npm run dev`, http://localhost:8080) and the app
(`cd frontend && npm run dev`, http://localhost:5173) in two terminals, and sign in as
`demo@example.com` with the password `Demo1234`. Emails the app sends, such as sign-up codes, land in
Mailpit at http://localhost:8025.

Before you call a change done, run what CI runs:

```bash
cd frontend && npm run lint && npm test && npm run build
cd server && npm test
```

- Use npm, and commit the updated `package-lock.json` when dependencies change.
- `npm run seed -- --reset` (in `server/`) wipes the local database and seeds it again, so ask first.
  The seed refuses to run against anything that isn't local.
- The server has no linter. Match the style of the code around you.

## Pull requests

- **Branch** from `main` and name it `<type>/<short-description>`, for example
  `fix/comment-reply-crash`. Contributors push to their fork and open the pull request against `main`
  on `kalamiohq/kalamio`.
- **Title** it with [Conventional Commits](https://www.conventionalcommits.org/) and a lowercase
  subject: `fix: crash when replying to a deleted comment`, `feat(editor): …`. The allowed types are
  `feat`, `fix`, `docs`, `test`, `refactor`, `perf`, `chore`, `ci`, `build`, `style` and `revert`. Pull
  requests are squash-merged, so the title becomes the commit on `main`. In a single-commit pull
  request, the commit message has to pass the same check.
- **Fill in [the template](.github/PULL_REQUEST_TEMPLATE.md):** what changed and why,
  `Closes #<issue>`, how you tested it, and the program the contributor is taking part in (WOCS,
  SWoC, Winter of Code 6.0 or NSoC), if any. Ask them if you don't know.
- **Show UI changes.** If anything looks different, the description needs a screenshot of the same
  screen before and after (or one short video that shows both), for phone and desktop if both
  changed. The `PR screenshots · UI changes` check fails until they're there. If the pull request
  changes UI code but nothing looks different, tick **No visible change** instead. If you can't
  capture and attach the screenshots yourself, tell the contributor which screens to capture.
- **Checks:** frontend lint, tests and build; server tests; `license/cla`; the PR title; CodeQL; and
  dependency review, which fails on a new dependency with a known high-severity vulnerability or a
  license that isn't compatible with AGPL-3.0.
- CodeRabbit, an AI reviewer, leaves a first review within minutes. Its comments are suggestions. A
  maintainer does the final review.
- **Never commit secrets:** real `.env` files, API keys, passwords, tokens or personal data.

## Code conventions

### Everywhere

- **Match the file you're in.** There's no Prettier. Most code uses 4-space indentation, some files use
  2, and quote and semicolon style varies from file to file. Don't reformat lines you aren't changing.
- **Use LF line endings.** Write new files with LF, and don't change the line endings of a file you
  edit: a converted file shows every line as changed.
- JavaScript ES modules on both sides, no TypeScript. Tests sit next to the code as `*.test.js` or
  `*.test.jsx`. Add or update them when behaviour changes.
- Many comments record why code is the way it is, often a bug it fixed. Read them before you change
  that code, and keep them true.
- Don't add a dependency for something a few lines of code can do.

### Frontend (`frontend/`)

- **Call the API through `src/common/api.js`**, the shared axios instance. It attaches and refreshes the
  access token, and it already shows toasts for an expired session, 413, 429, server errors and being
  offline, so don't add your own for those.
- **Fetch data with TanStack Query hooks** in `src/hooks/queries/` and `src/hooks/mutations/`. Every
  query key comes from `src/common/queryKeys.js`: add new keys there, and invalidate with them.
- **Batch repeated lookups.** When every card in a feed needs the same check, batch it the way
  `common/likeStatusLoader.js` does (built on `createBatchLoader.js`) instead of sending one request per
  card.
- **Use the theme tokens for colours, never hex values.** `tailwind.config.js` replaces Tailwind's
  colours and font sizes, so classes like `bg-gray-100` don't exist and `text-base` is 14px. The colour
  names are roles: `bg-white` is the page background and `text-black` the main text in both themes.
  Dark is the default theme. Light is `data-theme="light"` on `<html>`, and it swaps the values. Use
  `kalamio` for the brand orange, `text-kalamio-text` for small orange text, and `text-on-kalamio` for
  text on an orange background (white text on orange fails contrast). The tokens are defined in
  `src/index.css`.
- **Check every screen you change in both themes, at phone and desktop widths.**
- **Keep it accessible:** labels on inputs, buttons for actions, links for navigation, alt text on
  images, and everything usable with a keyboard. See the `*.accessibility.test.jsx` tests.
- **Set page titles with `usePageTitle(title)` or `useSeo({ … })`** from `src/common/`. They add
  " — Kalamio" themselves, so leave it out of the title. Pass `noindex: true` for private pages.
- **Adding a route?** Add it to `src/App.jsx` and to the known-routes regex in `frontend/nginx.conf`,
  which appears in three `server` blocks: change all three. Without that, the page still works in the
  browser, but production serves it with HTTP 404 and `noindex`, so search engines treat it as missing.
- **The logo is the `<Logo />` component** (`src/components/Logo.jsx`). Don't retype the wordmark in a
  font or recolour its orange dot ([brand/README.md](brand/README.md)).
- **Open the Socket.IO connection only where live delivery is needed.** Screens hold it with
  `acquireSocket()` and give it back with `releaseSocket()` (`src/common/socket.js`); today only
  Messages does. An open socket keeps the servers running at full cost, which is why badges and counts
  poll every 60 seconds instead. Don't connect at startup or keep the socket open.
- **Render HTML with `dangerouslySetInnerHTML` only when it comes from sanitized content.**
- **Tests** use Vitest, Testing Library and MSW. A request with no handler fails the test, so add one to
  `src/test/msw/handlers.js`, or with `server.use(…)` inside the test, for any endpoint a tested
  component calls.
- `vite.config.js` pins `build.target` to older browsers, so readers on older phones can still use the
  site. Don't raise it.

### Server (`server/`)

- **A new endpoint** gets a route in `routes/<area>.routes.js` and a handler in `controllers/`, wrapped
  in `asyncHandler` so errors reach `middleware/errorHandler.js`.
- **Check who's asking.** A route that reads or changes private data runs `verifyJWT`
  (`middleware/auth.js`), or `optionalJWT` when signed-out visitors are allowed too. `req.user` is the
  signed-in user's id. Check that they own what they're changing (article, comment, collection,
  message …), not only that they're signed in.
- **Validate the request body** with a Zod schema in `validators/schemas.js` and the `validate()`
  middleware before it reaches a query. Never put user-controlled objects into a Mongoose filter: a body
  like `{ "blog_id": { "$ne": null } }` is a NoSQL injection.
- **Sanitize user-written HTML** with sanitize-html before you store it, as the blog, comment, post and
  message controllers do.
- **Never log or return secrets:** passwords, sign-in codes, reset tokens, JWTs, session data or API
  keys, not even in error messages.
- **Rate-limit new public and auth endpoints** with a limiter from `middleware/rateLimiter.js`.
- **Caching:** public, non-personalized read endpoints use `cacheResponse({ ttl, tags })` from
  `middleware/cache.js`. A write that changes what they return needs `invalidateCacheOnWrite(tags)`
  with the same tags. Never cache a response that depends on the user.
- **Go easy on the database.** Avoid one query per item in a loop, select only the fields you need,
  and use `.lean()` for reads.
- **A new environment variable** goes in `server/.env.example`, with a value that works with the local
  Docker services, and in the configuration table in `docs/self-hosting.md`. Add it to `config/env.js`
  only if the API can't start without it. Most features (Google sign-in, Upstash caching, the AI
  assistant) are optional and switch off when their variables are missing.
- **Saved AI provider keys are encrypted** with `AI_KEY_ENCRYPTION_KEY` in a versioned `v1.` format
  (`services/ai/key-crypto.js`). Changing the format or the key makes every saved key unreadable, so
  that needs a migration and a maintainer's go-ahead.
- **Tests** use Vitest, with supertest for routes. Mongoose models are mocked with `vi.mock`, so tests
  never touch a real database; `routes/blog.routes.test.js` shows the pattern.
- **Never point a script in `scripts/` at a shared or production database.** The seed, migrations and
  backfills are for local data or for maintainers.

## Words and brand

- Kalamio is live at kalamio.com. Don't call it beta.
- Describe Kalamio on its own terms. Don't compare it to other products ("an alternative to …",
  "like …") in UI text, docs, the README or pull requests.
- Write UI text and docs in plain, friendly English. In text the name is "Kalamio"; the lowercase
  "kalamio." is the logo. The tagline is "Write to the world."
- Kalamio Orange is `#FD5002`. In code, use the `kalamio` colour tokens above. The full brand rules are
  in [brand/README.md](brand/README.md).

## Security

- **Found a vulnerability?** Stop and tell the contributor. It has to be reported privately, as
  [SECURITY.md](SECURITY.md) explains, and never described in a public issue, pull request, commit
  message or comment.
- Test against the local stack only, never against kalamio.com.
- Don't read, print or commit real secrets. `.env` files stay out of git; document new settings in
  `.env.example`.
- Workflows in `.github/workflows/` also run on pull requests from forks. Never check out or run pull
  request code under `pull_request_target`, keep `permissions` to what the job needs, and pass untrusted
  text (titles, branch names, descriptions) through environment variables instead of `${{ }}` inside
  `run:`.

## Leave these alone unless the issue is about them

- `LICENSE`, `CLA.md`, `CODE_OF_CONDUCT.md` and `SECURITY.md`
- `.github/workflows/`, `.github/scripts/` and `.coderabbit.yaml`
- `cloudbuild-*.yaml`, `.cloudbuild/`, the Dockerfiles and `frontend/nginx.conf` (adding a route, as
  described above, is fine)
- The files in `brand/`, which are rendered from its SVG masters
- Labels, assignees and milestones: maintainers set those

## Before you hand it back

- [ ] The issue is assigned to the contributor (and has `accepted`, if it's a feature)
- [ ] `npm run lint`, `npm test` and `npm run build` pass in `frontend/`, and `npm test` passes in
      `server/`
- [ ] Tests cover the new or changed behaviour
- [ ] The diff holds only this change: no reformatting, no line-ending changes, no unrelated fixes
- [ ] The title follows Conventional Commits, and the description fills in the template with
      `Closes #<issue>`
- [ ] UI changes have before and after screenshots, or **No visible change** is ticked
- [ ] No secrets, `.env` files or personal data, and no AI co-author lines

Questions go to [GitHub Discussions](https://github.com/kalamiohq/kalamio/discussions) or
[Discord](https://kalamio.com/discord).
