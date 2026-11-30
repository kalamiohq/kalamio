# Kalamio

@../AGENTS.md

## Claude Code

- [AGENTS.md](../AGENTS.md), imported above, is the one guide that every AI tool reads. Put rules for
  all agents there, and only Claude Code specifics here.
- `.claude/settings.json` is shared by everyone who uses Claude Code in this repository. It turns off
  Claude's commit and pull request attribution (the contributor is the author), stops Claude from
  reading `.env` and `.htpasswd` files, and pre-approves the frontend and server test, lint and build
  commands. Personal settings go in `.claude/settings.local.json`, which git ignores.
- `.claude/launch.json` defines the dev servers for the preview in the Claude desktop app: `frontend`
  (port 5173) and `api` (port 8080). Run `docker compose up -d` first.
- For UI changes, look at the result in the browser at phone and desktop widths, in light and dark
  themes, before you call it done.
