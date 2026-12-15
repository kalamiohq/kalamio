# Contributing to Kalamio

Thanks for your interest in Kalamio! Bug fixes, features, docs, tests, and design
feedback are all welcome. This guide gets you from zero to a merged pull request.

## Before you start

- **Read the [Code of Conduct](CODE_OF_CONDUCT.md).** We expect everyone to follow it.
- **Sign the [CLA](CLA.md).** When you open your first pull request, the CLA Assistant check
  comments on it. To sign, read the CLA and reply on the pull request with
  `I have read the CLA Document and I hereby sign the CLA`. You only do it once. You keep
  the copyright to your work — the CLA explains exactly what you grant.
- **Pick something to work on, and wait to be assigned.** Issues labeled
  [`good first issue`](https://github.com/kalamiohq/kalamio/labels/good%20first%20issue) are
  a great start. Comment on the issue to claim it, then wait for a maintainer to assign it to
  you before you open a pull request, so two people don't build the same thing. Pull requests
  for issues that aren't assigned to you may be closed.
- **Contributing through a program?** If you're taking part in Winter of Code Social (WOCS),
  Winter of Code 6.0 or NSoC, say so when you claim an issue, and tick it under **Program** in the
  pull request template. A maintainer then adds the program's labels before merging, which is what
  gets your contribution counted.
- **Work on one issue at a time, and keep it moving.** To give everyone a turn, you can hold one
  open issue at a time. Claim your next one once your pull request is merged. If an issue or pull
  request of yours has no update for 7 days (14 for issues labeled
  [`difficulty: hard`](https://github.com/kalamiohq/kalamio/labels/difficulty%3A%20hard)), a
  maintainer may unassign you or close the pull request so someone else can pick it up. Any update
  resets the clock, even "I'm stuck on X" or "I need until Friday", and the clock stops while your
  pull request is waiting on a maintainer. You're always welcome to claim another issue later.
- **Discuss big changes first, and wait for the `accepted` label.** For a new feature or a
  large refactor, open an issue before writing code, so we can agree on the approach. Once we
  agree it fits Kalamio and how it should be built, a maintainer adds the
  [`accepted`](https://github.com/kalamiohq/kalamio/labels/accepted) label — that's your go-ahead.
  Ticking "I'd like to work on this myself" on the issue doesn't count as the go-ahead. Pull
  requests for features without an accepted issue may be closed. Bug fixes, docs, and tests
  don't need the label.
- **Test on your local setup, never on kalamio.com.** kalamio.com is the live site, and real readers
  see everything posted there. Don't publish test articles, comments or messages on it. The
  [local setup](#local-setup) comes with demo accounts and articles to test with. To reach a
  maintainer, use [Discord](https://kalamio.com/discord) or
  [GitHub Discussions](https://github.com/kalamiohq/kalamio/discussions), not a post.
- **Found a security problem?** Don't open a public issue — follow [SECURITY.md](SECURITY.md).

## GitHub Codespaces

[![Open in GitHub Codespaces](https://github.com/codespaces/badge.svg)](https://codespaces.new/kalamiohq/kalamio)

Click the badge above (or **Code → Codespaces → Create codespace** on GitHub) for a ready-to-run
environment with Node 22, MongoDB, Redis, RustFS, Mailpit, and seeded demo data.

Once the Codespace finishes starting:

- Forwarded port **5173** opens the app — log in as **`demo@example.com`** with password **`Demo1234`**.
- Forwarded port **8025** opens Mailpit (the local email inbox), and port **8080** is the API.
- The API and Vite dev servers start automatically in the background (logs are in
  `/tmp/kalamio-server.log` and `/tmp/kalamio-frontend.log`).

## Local setup

You don't need any cloud accounts. Docker runs a local database, Redis, S3-compatible
image storage, and an email inbox for you.

**Prerequisites:** [Node.js 22](https://nodejs.org/) (see `.nvmrc`), and
[Docker](https://docs.docker.com/get-docker/) with Compose.

```bash
# 1. Fork the repo on GitHub, then clone your fork
git clone https://github.com/<your-username>/kalamio.git
cd kalamio

# 2. Start the local services (MongoDB, Redis, storage, email)
docker compose up -d

# 3. Create env files — the examples already work with the local services
cp server/.env.example server/.env
cp frontend/.env.example frontend/.env

# 4. Install dependencies
cd server && npm install && cd ..
cd frontend && npm install && cd ..

# 5. Fill the local database with demo users and articles
cd server && npm run seed && cd ..

# 6. Run the API and the app (two terminals)
cd server && npm run dev        # API on http://localhost:8080
cd frontend && npm run dev      # app on http://localhost:5173
```

Open http://localhost:5173 and log in as **`demo@example.com`** with password **`Demo1234`**.
The seed creates six writers (all with that password), twelve articles across every home page
topic, comments, likes, follows, a publication and a draft. Log in as two different users in
two browsers to test likes, follows and chat. The welcome article lists every account.

You can also sign up with your own email: the verification code is "emailed" to the local
inbox at **http://localhost:8025**.

| What                             | Where                                                               |
| -------------------------------- | ------------------------------------------------------------------- |
| App                              | http://localhost:5173                                               |
| API                              | http://localhost:8080                                               |
| Email inbox (Mailpit)            | http://localhost:8025                                               |
| Uploaded images (RustFS console) | http://localhost:9001 — login `kalamio` / `kalamio-dev-secret`      |
| MongoDB                          | `mongodb://localhost:27017/kalamio` (use MongoDB Compass to browse) |

**Useful commands**

```bash
docker compose ps         # check the services are running
docker compose down       # stop them (your data is kept)
docker compose down -v    # stop and wipe all local data
npm run seed -- --reset   # (in server/) wipe the local database and seed it again
```

The seed only runs against local services: it refuses to touch MongoDB Atlas, real AWS S3,
or anything with `NODE_ENV=production`.

**Optional features** — Google sign-in and Upstash response caching are off by default.
The app works fine without them. See `server/.env.example` if you want to turn them on.

### Troubleshooting

- **API calls go to `undefinedapi/v1/...`** — `frontend/.env` is missing. Create it (step 3)
  and restart `npm run dev`; Vite only reads env files at startup.
- **"Missing required environment variables"** — `server/.env` is missing (step 3).
- **Port already in use** — something else uses 27017, 6379, 9000, 9001, 1025 or 8025.
  Stop it, or change the left-hand port in `docker-compose.yml`.

## Project structure

```
frontend/          React 18 + Vite, Tailwind CSS, TipTap editor, TanStack Query
  src/pages/       one component per route
  src/components/  shared UI components
  src/common/      API client, upload, socket and other helpers
  src/hooks/       custom React hooks
server/            Node.js + Express REST API, MongoDB via Mongoose, Socket.IO
  routes/          URL → controller mapping (all under /api/v1)
  controllers/     request handlers
  services/        business logic (email, tokens, OTP, …)
  Schema/          Mongoose models
  validators/      Zod request schemas
  middleware/      auth, rate limits, caching, validation, errors
  config/          database, S3, Redis, Socket.IO, env checks
docker-compose.yml local development services
```

## Adding a translation

Kalamio uses `react-i18next` for frontend translations. Translation files are stored in
`frontend/src/locales/`, with one directory per language.

### Adding or updating a translation key

1. Add the key to the English translation file:
   `frontend/src/locales/en/translation.json`.
2. Add the same key to every supported language file, using the appropriate translation.
   For Hindi, update `frontend/src/locales/hi/translation.json`.
3. Use the translation key in React components with the `useTranslation` hook:

    ```jsx
    import { useTranslation } from "react-i18next";

    const Example = () => {
        const { t } = useTranslation();

        return <h1>{t("navigation.home")}</h1>;
    };
    ```

4. Keep translation keys consistent across language files and use descriptive,
   namespaced keys to organize related text.
5. Do not hardcode user-facing text in components when it should be translated.

### Adding a new language

1. Create a language directory under `frontend/src/locales/`, using its language code
   (for example, `frontend/src/locales/<language-code>/`).
2. Add a `translation.json` file containing translations for all existing keys.
3. Update `frontend/src/i18n.js` to:
    - Add the language code to `supportedLngs`.
    - Configure its translation file to load dynamically through the resources backend.
4. Add the language as an option in the language selector in
   `frontend/src/pages/language-settings.page.jsx`.
5. Display the language's name in its native script, regardless of the currently
   selected interface language.
6. Add or update tests to verify language switching, translated UI labels, and
   persistence through the `kalamio-language` localStorage key.

English is the fallback language. Non-English translation files should be dynamically
loaded rather than included in the initial English bundle.

## Making a change

1. **Create a branch** from `main`, named `<type>/<short-description>`, for example
   `fix/comment-reply-crash` or `feat/draft-autosave`.
2. **Make your change.** Keep pull requests focused — one fix or feature per PR is much
   easier to review.
3. **Add or update tests** when you change behavior. Both apps use Vitest:
    ```bash
    cd server && npm test
    cd frontend && npm test && npm run build
    ```
4. **Commit** using [Conventional Commits](https://www.conventionalcommits.org/):
   `feat: add draft autosave`, `fix: crash when replying to a deleted comment`.
   Common types are `feat`, `fix`, `docs`, `test`, `refactor`, `perf`, and `chore`.
5. **Never commit secrets** — real `.env` files, API keys, passwords, or tokens.

## Opening a pull request

1. Push your branch to your fork and open a pull request against `main`.
2. Give it a Conventional Commits title (`fix: …`, `feat(editor): …`). PRs are
   squash-merged, so the title becomes the commit on `main`. If the PR has a
   single commit, that commit's message has to follow the format too.
3. Fill in the pull request template: what changed, why, and how you tested it.
   If the PR changes how anything looks, add a screenshot of the same screen before
   and after the change (or one short video that shows both), for phone and desktop
   if both changed. The `PR screenshots · UI changes` check fails until they're in the
   description. If the PR changes UI code but nothing looks different, tick
   **No visible change** in the template instead.
4. Make sure:
    - the CLA check (`license/cla`) is green (sign as its comment explains if it isn't,
      or comment `recheck` to run it again),
    - CI passes (frontend build + tests, server tests),
    - the PR title, CodeQL and dependency review checks pass. Dependency review
      fails if the PR adds a package with a known high-severity vulnerability or
      a license that isn't compatible with AGPL-3.0.
5. CodeRabbit (an AI reviewer) leaves a first review within a few minutes. You can
   reply to it in the PR. Its comments are suggestions, not requirements.
6. A maintainer will review it. We may ask for changes — that's a normal part of the process.

## Using an AI assistant

AI coding assistants are welcome. [AGENTS.md](AGENTS.md) gives them Kalamio's setup, rules and code
conventions, and most tools read it on their own (Claude Code reads it through `.claude/CLAUDE.md`).
If yours doesn't, point it at that file.

You're still the author: read and test everything it writes before you open a pull request, and claim
issues, sign the CLA and answer reviews yourself.

## Share your contribution

Got a pull request merged? That's worth celebrating. When it's merged, a comment on your PR
gives you ready-made share links and a suggested post. Post about it on LinkedIn or X and tag
us, and we'll like and reshare it:

|              | Tag                                                                                                                          |
| ------------ | ---------------------------------------------------------------------------------------------------------------------------- |
| **LinkedIn** | [Harish Sehlangia](https://linkedin.com/in/harishsehlangia) and the [Kalamio page](https://www.linkedin.com/company/kalamio) |
| **X**        | [@harishsehlangia](https://x.com/harishsehlangia) and [@kalamiohq](https://x.com/kalamiohq)                                  |

On LinkedIn, type `@` and pick the name from the list, or it won't become a tag. Add
`#KalamioContributor` so we can find your post even if the tag doesn't stick.

## Questions?

Ask in [GitHub Discussions](https://github.com/kalamiohq/kalamio/discussions), chat with us on
[Discord](https://kalamio.com/discord), or open an issue. Thanks for helping build Kalamio!
