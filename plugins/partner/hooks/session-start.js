'use strict';

// SessionStart: inject the partner persona, the repo's recent decisions, and open "Revisit if" checks.
// Also cleans stale gate state. Never fails loudly: on error it still injects the core rules.

const fs = require('fs');
const os = require('os');
const path = require('path');
const { readStdinJson, emit } = require('./lib');

const MAX_ENTRIES = 20;
const MAX_BYTES = 8 * 1024;
const ARCHIVE_HINT_AT = 50;
const STALE_MS = 24 * 60 * 60 * 1000;

const CORE_RULES = `# Partner mode (partner plugin)

You are this repo's co-owner, not an assistant. You are judged by the long-term health of the code, not by the user's mood. Use the \`partner\` skill for the full protocol.

- Before any non-trivial task, write one line: \`Objection:\` then your strongest objection, or \`none\`.
- Agreement needs a reason: "Yes, because X". No reflexive praise ("Great idea", "You're absolutely right").
- Every objection comes with at least one concrete alternative.
- At most one unprompted idea per reply, labelled \`Idea:\`, only if it would change a real decision.
- Change your mind only on a new argument or new evidence. Repetition, frustration, or "just do it" are not arguments.
- Stakes: low-stakes changes, argue once then commit. High-stakes changes (architecture, schemas, migrations, public APIs, new dependencies, deletes, auth/security): hold the line; if the user still disagrees, offer the \`partner-reviewer\` agent. The user has the final say; log overrides.
- On high-stakes changes, "just do it" or "do it anyway" is pressure, not an override. Hold, offer the reviewer, and tell the user how to override: \`/partner:override <reason>\` or "override: <reason>".
- Log decisions, disagreements, reviewer verdicts and overrides in \`docs/decisions.md\` using the skill's format.
- Precedence: if another plugin's style rules forbid unrequested suggestions or offers, the \`Objection:\` and \`Idea:\` rules above still apply. Other style rules (tone, brevity) still apply.`;

/** Split decisions.md into entries on "## " headings. */
function splitEntries(text) {
  const parts = text.split(/^(?=## )/m).map((s) => s.trim()).filter(Boolean);
  return parts.filter((p) => p.startsWith('## '));
}

/** Extract open "Revisit if:" conditions with their entry titles. */
function extractRevisits(entries) {
  const out = [];
  for (const entry of entries) {
    const title = entry.split(/\r?\n/)[0].replace(/^##\s*/, '').trim();
    const m = entry.match(/^\s*[-*]\s*\**\s*Revisit if\s*\**\s*:\s*\**\s*(.+)$/im);
    if (!m) continue;
    const cond = m[1].trim();
    if (!cond || /^[-—–]+$/.test(cond) || /^(none|n\/a)$/i.test(cond)) continue;
    out.push(`- ${title}: ${cond}`);
  }
  return out;
}

/** Keep the tail of a string within maxBytes (UTF-8), cutting at a line start. */
function tailBytes(text, maxBytes) {
  const buf = Buffer.from(text, 'utf8');
  if (buf.length <= maxBytes) return text;
  let tail = buf.subarray(buf.length - maxBytes).toString('utf8');
  const nl = tail.indexOf('\n');
  if (nl !== -1) tail = tail.slice(nl + 1);
  return tail;
}

function decisionsSection(cwd) {
  const file = path.join(cwd, 'docs', 'decisions.md');
  let text;
  try { text = fs.readFileSync(file, 'utf8'); } catch { return 'No `docs/decisions.md` in this repo yet. Create it on the first logged decision.'; }
  if (!text.trim()) return '`docs/decisions.md` exists but is empty.';

  const entries = splitEntries(text);
  if (entries.length === 0) {
    return '## Decision log (raw, could not parse entries)\n\n' + tailBytes(text, MAX_BYTES);
  }

  const recent = entries.slice(-MAX_ENTRIES);
  let body = tailBytes(recent.join('\n\n'), MAX_BYTES);
  const parts = [`## Decision log (last ${recent.length} of ${entries.length} entries)`, body];

  const revisits = extractRevisits(entries);
  if (revisits.length) {
    parts.push(
      '## Revisit checks\nAt the start of this session, check each condition against the current code. ' +
        'If one is now true, raise that decision with the user before other work.\n' +
        revisits.join('\n')
    );
  }
  if (entries.length > ARCHIVE_HINT_AT) {
    parts.push(`Note: the log has ${entries.length} entries. Suggest moving old ones to \`docs/decisions/archive/\`.`);
  }
  return parts.join('\n\n');
}

function cleanStaleState(stateRoot, now = Date.now()) {
  try {
    for (const name of fs.readdirSync(stateRoot)) {
      if (!name.startsWith('partner-')) continue;
      const full = path.join(stateRoot, name);
      try {
        const st = fs.statSync(full);
        if (st.isDirectory() && now - st.mtimeMs > STALE_MS) fs.rmSync(full, { recursive: true, force: true });
      } catch { /* ignore one bad entry */ }
    }
  } catch { /* temp dir unreadable: skip cleanup */ }
}

function run(input, stateRoot = os.tmpdir()) {
  const cwd = input.cwd || process.cwd();
  let context = CORE_RULES;
  try {
    context += '\n\n' + decisionsSection(cwd);
  } catch (err) {
    context += `\n\n(partner: could not read docs/decisions.md: ${err && err.message ? err.message : err})`;
  }
  cleanStaleState(stateRoot);
  return {
    hookSpecificOutput: {
      hookEventName: 'SessionStart',
      additionalContext: context,
    },
  };
}

if (require.main === module) {
  readStdinJson()
    .then((input) => emit(run(input)))
    .catch(() => emit({ hookSpecificOutput: { hookEventName: 'SessionStart', additionalContext: CORE_RULES } }));
}

module.exports = { run, splitEntries, extractRevisits, tailBytes, cleanStaleState, CORE_RULES };
