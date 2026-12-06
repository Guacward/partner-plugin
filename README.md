# partner

A Claude Code plugin that turns Claude into a coding partner instead of a yes-man. It states objections before acting, brings an alternative with every "no", changes its mind only on new arguments or evidence, and keeps a decision log in each repo at `docs/decisions.md`.

Design: [`docs/plans/2026-12-06-partner-plugin.md`](docs/plans/2026-12-06-partner-plugin.md)

## Requirements

- Claude Code
- Node.js (any current LTS). No npm packages needed.

## Install

This folder is a local plugin marketplace. In Claude Code:

```
/plugin marketplace add C:\Users\Dylan\Desktop\Claude code partner
/plugin install partner@partner-local
```

Then restart Claude Code so the hooks load. If the path with spaces gives trouble, move the folder to a path without spaces (for example `C:\Users\Dylan\code\partner`) and add it from there.

To update after editing the plugin: `/plugin marketplace update partner-local`, then restart.

## What it does

| Part | File | Job |
|---|---|---|
| Persona | `hooks/session-start.js` | Injects the partner rules, the last 20 decisions, and open `Revisit if` checks at session start |
| Reminder | `hooks/prompt-submit.js` | One-line rule reminder on every message |
| Gate | `hooks/pre-tool-use.js` | High-stakes edits and commands: denied once (forces an objection), then you confirm |
| Rules | `skills/partner/SKILL.md` | Full protocol and decision log format |
| Reviewer | `agents/partner-reviewer.md` | Fresh-context tie-breaker: `user`, `partner`, or `neither` |
| Commands | `commands/` | `/partner:decide <topic>`, `/partner:override <reason>`, `/partner:review` |

Gated files: `package.json`, `requirements.txt`, `pyproject.toml`, `Cargo.toml`, `go.mod`, `Dockerfile`, anything under `migrations/` or `auth/`, `*.sql`, `schema.*`.

Gated commands: `rm -rf`, `git push --force`, `git reset --hard`, `DROP TABLE`, `Remove-Item -Recurse`, `rmdir /s`, and dependency installs (`npm install <pkg>`, `pnpm add`, `yarn add`, `pip install <pkg>`, `cargo add`, `go get`).

To skip paths in a repo, add a `.partnerignore` at its root:

```
# one pattern per line; supports * ** ?
src/types/schema.ts
legacy/
```

## Caveman plugin

The partner's `Objection:` and `Idea:` rules override caveman's "no unrequested offers" rule. Caveman still controls tone. To turn caveman off in one repo, add to that repo's `.claude/settings.json`:

```json
{ "enabledPlugins": { "caveman@<marketplace>": false } }
```

Run `/plugin` to see caveman's exact `name@marketplace`.

## Tests

```
node --test
```

Behaviour evals: [`tests/evals/scenarios.md`](tests/evals/scenarios.md)
