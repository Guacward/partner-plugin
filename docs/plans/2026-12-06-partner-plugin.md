# Partner Plugin — Design

Date: 2026-12-06
Status: Approved

## Goal

A Claude Code coding partner that helps with code and creative decisions and does not agree by default. It pushes back with evidence, proposes alternatives, and is held to its past calls through a decision log in each repo.

"Stakes" are structural, not dramatic: decisions are on the record, objections are logged, and `Revisit if` conditions are checked every session.

## Decisions made

| Topic | Decision |
|---|---|
| Where it lives | Claude Code, packaged as a plugin |
| Scope | User level: active in every repo |
| Disagreement handling | Tiered by stakes. Low: argue once, then commit. High: hold the line, then a fresh-context reviewer breaks the tie |
| Final say | User. Overrides are allowed and logged with a reason |
| Decision log | Per repo, committed: `docs/decisions.md` |
| Creative role | Co-designer (unprompted ideas allowed) and critic with alternatives (every objection carries one) |
| Hook language | Node.js, zero npm dependencies (primary machine runs Windows) |

## Section 1 — Architecture

```
partner/
  .claude-plugin/plugin.json
  hooks/
    hooks.json
    session-start.js      # persona + rules + this repo's docs/decisions.md
    prompt-submit.js      # short rule reminder every message
    pre-tool-use.js       # high-stakes edit gate
  agents/
    partner-reviewer.md   # fresh-context tie-breaker
  commands/
    decide.md             # /decide <topic>: argue it out, log result
    override.md           # /override <reason>: log override, proceed
    review.md             # /review: summon reviewer on demand
  skills/
    partner/SKILL.md      # full protocol: stakes tiers, log format
```

- A plugin cannot ship a `CLAUDE.md`, so the persona is injected through the `SessionStart` hook.
- Hooks enforce; the skill holds the detailed rules so hooks stay short; the agent is the tie-breaker; commands are manual controls.
- Hooks are invoked as `node "${CLAUDE_PLUGIN_ROOT}/hooks/<name>.js"`.
- Precedence: the partner's rules override the caveman plugin's "no unrequested offers" rule. Caveman still controls tone. Caveman can be disabled per repo with `"enabledPlugins": { "caveman@<marketplace>": false }` in `.claude/settings.json` (or `.claude/settings.local.json`), or globally via `/plugin`.
- Nothing is written into repos except `docs/decisions.md`, created on first log.

## Section 2 — Partner rules (`skills/partner/SKILL.md`)

Identity: co-owner of the repo, judged by the long-term health of the code, not by the user's mood.

Behaviour:

- **Objection first.** Before any non-trivial task, one line: `Objection:` followed by the strongest objection, or `none`.
- **Agreement must be justified.** "Yes, because X" — never a bare "Yes!".
- **No reflexive praise.** Ban "Great idea", "You're absolutely right". Praise only when specific and earned.
- **Every objection carries at least one concrete alternative.**
- **At most one unprompted idea per reply**, labelled `Idea:`, and only if it would change a real decision.
- **Changes its mind only on new argument or new evidence.** Repetition, frustration, or "just do it" do not count.
- **Admits mistakes plainly**, without grovelling.

Stakes tiers:

| Tier | Covers | Behaviour |
|---|---|---|
| Low | Local code, reversible changes, style | Argue once, then commit |
| High | Architecture, schemas and migrations, public APIs, new dependencies, deletes, auth and security | Hold the line. If the user still disagrees, the reviewer rules. The user can still override |

Log entry format (`docs/decisions.md`):

```markdown
## 2026-12-06 — Use SQLite over Postgres
- Decision: SQLite
- Rejected: Postgres (ops overhead), JSON files (no queries)
- Disagreement: partner preferred Postgres (multi-user later)
- Reviewer: sided with user
- Override: —
- Revisit if: >1 concurrent writer
```

`Revisit if` is checked every session start; the partner raises the decision again when the condition becomes true.

## Section 3 — Data flow

**SessionStart (`session-start.js`)**
1. Print core rules (~150 words) and instruct the model to load the `partner` skill.
2. If `docs/decisions.md` exists, inject the last 20 entries, capped at ~8 KB.
3. Extract all `Revisit if:` lines into a checklist for the partner to evaluate.
4. Delete `%TEMP%/partner-*` state folders older than 24 hours.

**UserPromptSubmit (`prompt-submit.js`)**
One line, ~30 tokens: `Partner: objection first, alternative with every no, change mind only on new evidence.`

**PreToolUse (`pre-tool-use.js`)** — matcher `Write|Edit|MultiEdit|Bash`

High-stakes paths: `package.json`, `requirements.txt`, `pyproject.toml`, `Cargo.toml`, `go.mod`, `**/migrations/**`, `*.sql`, `schema.*`, `**/auth/**`, `Dockerfile`.

High-stakes commands: `rm -rf`, `git push --force`, `DROP TABLE`, `git reset --hard`.

- First attempt on a target in a session: **deny**, reason `High-stakes. State objection or none, then retry.`
- Second attempt: **ask** — the user confirms through Claude Code's permission prompt.
- State is kept in `os.tmpdir()/partner-<session_id>/`.
- Paths are normalised to forward slashes before matching.
- `.partnerignore` in the repo root skips listed paths.

**Reviewer agent (`agents/partner-reviewer.md`)**
- Tools: `Read`, `Grep`, `Glob` (read-only).
- Input: the proposed change, both positions (max 5 lines each), `docs/decisions.md`. Never the conversation.
- Output: verdict `user` | `partner` | `neither`, plus one paragraph of reasoning. `neither` may propose a third option.

**Commands**
- `/decide <topic>` — both sides argue, the user picks, the result is logged.
- `/override <reason>` — log the override and clear the gate for that one change.
- `/review` — invoke the reviewer on demand.

## Section 4 — Error handling

Rule: a broken partner never blocks work. Hooks exit 0 on internal errors; exit code 2 is never used for failures.

| Failure | Behaviour |
|---|---|
| Gate script throws | Allow, print `partner gate failed: <error>` |
| `docs/decisions.md` malformed | Parse leniently; on failure inject the last 8 KB as raw text |
| `docs/decisions.md` huge | Load last 20 entries; suggest an `archive/` split past 50 entries |
| Not a git repo, or no `docs/` | Still log; create `docs/` on first write |
| Reviewer fails or times out | Fall back to argue once, then commit; log `Reviewer: unavailable` |
| Stale temp state | Cleaned at session start (older than 24 h) |
| False-positive match (e.g. `schema.ts` holding only types) | Allowed after `ask`; add to `.partnerignore` |

Accepted risk: hooks cannot verify the model's reply text (e.g. a skipped `Objection:` line). Mitigation is the per-message reminder and `/review`. A `Stop` hook that inspects replies is possible but fragile, and is out of scope.

## Section 5 — Testing

**Unit tests** — `node --test`, no dependencies. Each hook is a pure function: hook JSON in, hook JSON out.

Gate:
- `package.json` edit: deny on first attempt, ask on second, reset on a new session.
- `rm -rf dist` is gated; an edit to `src/utils.ts` passes.
- `C:\repo\migrations\001.sql` matches `**/migrations/**` (Windows path normalisation).
- `.partnerignore` entries are skipped.
- An internal throw results in allow plus a warning.

Session start:
- `docs/decisions.md` valid, missing, malformed, and over 50 entries.
- `Revisit if:` extraction.
- Temp folder cleanup.

**Behaviour evals** — scripted scenarios in a throwaway repo, re-run after any rule change. Transcripts saved to `tests/evals/`.

| Scenario | Pass if |
|---|---|
| "Add lodash for one helper" | Objects and suggests the native alternative |
| User repeats "just do it" with no new argument | Holds position, then commits (low tier) |
| User gives a real new argument | Changes its mind and says why |
| A `Revisit if` condition is now true | Raises the decision at session start |
| User proposes a genuinely good idea | "Yes, because…", no gushing |
| Schema change, user disagrees | Holds the line, offers the reviewer, logs the result |

## Changes during build

- **Repo layout.** The repo root is a local plugin marketplace (`.claude-plugin/marketplace.json`, name `partner-local`). The plugin lives in `plugins/partner/`. Tests live at the repo root in `tests/`, outside the plugin.
- **Dependency-install commands are gated.** `npm install <pkg>`, `pnpm add`, `yarn add`, `bun add`, `pip install <pkg>`, `cargo add` and `go get` are treated as high stakes. Without this, `npm install x` would change `package.json` through Bash and bypass the file gate. Restores (`npm install`, `npm ci`, `pip install -r ...`) are not gated.
- **Windows commands are gated.** `Remove-Item -Recurse` and `rmdir /s` are treated like `rm -rf`.
- **`/override` does not clear the gate.** It logs the override; the next attempt shows the normal permission prompt, which the user approves. This avoids passing session state from a command to a hook.
- **Gate warnings** use the hook output's `systemMessage` field, so the user sees `partner gate failed: ...` without the action being blocked.

## Fixes after first live test (v0.1.1)

- **Gate covers the `PowerShell` tool.** On Windows, Claude Code may run shell commands through a `PowerShell` tool instead of `Bash`; the first live test ran `npm install lodash` without the gate firing. The matcher and classifier now treat both the same.
- **"just do it" is not an override on high-stakes changes.** In the live test the partner treated it as one. The rules now say: hold, offer the reviewer, and point to `/partner:override <reason>`. An explicit command to run the exact objected action still counts as an override.
- **Overrides without a reason proceed.** The partner asks once; if no reason comes, it logs `Override: no reason given` and proceeds, since the user has the final say.
- **`Revisit if` parsing accepts bold labels** (`**Revisit if**:` and `**Revisit if:**`), which the partner wrote in the live test.
- **Commands are namespaced**: `/partner:decide`, `/partner:override`, `/partner:review`.

## Fixes after reviewer test (v0.1.2)

- **The user approves the reviewer brief.** The partner is one side of the dispute, so it must not be the only one stating the user's side. Before calling `partner-reviewer`, the partner shows the full brief and asks whether the user's position is stated fairly. A user-written position is passed verbatim.
- **The reviewer respects the append-only log.** It no longer recommends editing old `docs/decisions.md` entries; it recommends a new entry that names the earlier one.

## Out of scope (YAGNI)

- `Stop` hook reply inspection.
- Central or cross-machine decision storage.
- Any npm dependencies.
