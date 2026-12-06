'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { run, extractRevisits, splitEntries, cleanStaleState } = require('../plugins/partner/hooks/session-start');

function repoWith(decisions) {
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'repo-'));
  if (decisions !== undefined) {
    fs.mkdirSync(path.join(repo, 'docs'));
    fs.writeFileSync(path.join(repo, 'docs', 'decisions.md'), decisions);
  }
  return repo;
}

const ctx = (out) => out.hookSpecificOutput.additionalContext;
const emptyState = () => fs.mkdtempSync(path.join(os.tmpdir(), 'state-'));

function entry(n, revisit = '—') {
  return `## 2026-12-0${(n % 9) + 1} — Decision ${n}\n- Decision: X${n}\n- Rejected: Y\n- Disagreement: —\n- Reviewer: —\n- Override: —\n- Revisit if: ${revisit}\n`;
}

test('always injects core rules', () => {
  const out = run({ cwd: repoWith() }, emptyState());
  assert.strictEqual(out.hookSpecificOutput.hookEventName, 'SessionStart');
  assert.match(ctx(out), /Partner mode/);
  assert.match(ctx(out), /No `docs\/decisions.md`/);
});

test('valid log is injected with revisit checks', () => {
  const log = '# Decisions\n\n' + entry(1, '>1 concurrent writer') + '\n' + entry(2);
  const out = run({ cwd: repoWith(log) }, emptyState());
  assert.match(ctx(out), /last 2 of 2 entries/);
  assert.match(ctx(out), /Revisit checks/);
  assert.match(ctx(out), /Decision 1: >1 concurrent writer/);
  assert.doesNotMatch(ctx(out), /Decision 2: —/);
});

test('malformed log falls back to raw text', () => {
  const out = run({ cwd: repoWith('just some notes\nno headings here\n') }, emptyState());
  assert.match(ctx(out), /raw, could not parse/);
  assert.match(ctx(out), /just some notes/);
});

test('empty log', () => {
  const out = run({ cwd: repoWith('   \n') }, emptyState());
  assert.match(ctx(out), /exists but is empty/);
});

test('large log: last 20 entries, archive hint, size cap', () => {
  let log = '';
  for (let i = 1; i <= 60; i++) log += entry(i) + '\n';
  const out = run({ cwd: repoWith(log) }, emptyState());
  assert.match(ctx(out), /last 20 of 60 entries/);
  assert.match(ctx(out), /Suggest moving old ones/);
  assert.match(ctx(out), /Decision 60/);
  assert.doesNotMatch(ctx(out), /Decision 40\n/);
  assert.ok(Buffer.byteLength(ctx(out)) < 8 * 1024 + 4096);
});

test('revisit extraction covers old entries too', () => {
  let log = entry(1, 'users > 1k');
  for (let i = 2; i <= 30; i++) log += '\n' + entry(i);
  const revisits = extractRevisits(splitEntries(log));
  assert.deepStrictEqual(revisits, ['- 2026-12-02 — Decision 1: users > 1k']);
});

test('stale state folders are cleaned, fresh ones kept', () => {
  const root = emptyState();
  const stale = path.join(root, 'partner-old');
  const fresh = path.join(root, 'partner-new');
  const other = path.join(root, 'something-else');
  for (const d of [stale, fresh, other]) fs.mkdirSync(d);
  const old = new Date(Date.now() - 25 * 60 * 60 * 1000);
  fs.utimesSync(stale, old, old);
  fs.utimesSync(other, old, old);
  cleanStaleState(root);
  assert.ok(!fs.existsSync(stale));
  assert.ok(fs.existsSync(fresh));
  assert.ok(fs.existsSync(other));
});

test('revisit extraction handles bold markdown labels', () => {
  const log = [
    '## 2026-12-06 — Add lodash',
    '- **Decision**: lodash',
    '- **Revisit if**: lodash is used at one call site in 3 months',
    '',
    '## 2026-12-07 — Other',
    '- **Revisit if:** users > 1k',
    '',
    '## 2026-12-08 — Closed',
    '- **Revisit if**: —',
  ].join('\n');
  assert.deepStrictEqual(extractRevisits(splitEntries(log)), [
    '- 2026-12-06 — Add lodash: lodash is used at one call site in 3 months',
    '- 2026-12-07 — Other: users > 1k',
  ]);
});
