'use strict';

// PreToolUse gate for high-stakes edits and commands.
// First attempt on a target in a session: deny (forces the partner to state its objection).
// Later attempts: ask (the user confirms through Claude Code's permission prompt).
// Any internal error: allow, with a visible warning. The gate never blocks work by crashing.

const fs = require('fs');
const os = require('os');
const path = require('path');
const { readStdinJson, normalizePath, relativeTo, globToRegex, emit } = require('./lib');

const HIGH_STAKES_BASENAMES = new Set([
  'package.json',
  'requirements.txt',
  'pyproject.toml',
  'cargo.toml',
  'go.mod',
  'dockerfile',
]);

const HIGH_STAKES_PATH_RULES = [
  { re: /(^|\/)migrations\//, label: 'migration' },
  { re: /\.sql$/, label: 'SQL file' },
  { re: /(^|\/)schema\.[^/]+$/, label: 'schema file' },
  { re: /(^|\/)auth\//, label: 'auth code' },
];

const DESTRUCTIVE_COMMANDS = [
  { re: /\brm\s+(?:-[a-z]*r[a-z]*f[a-z]*|-[a-z]*f[a-z]*r[a-z]*|-r\s+-f|-f\s+-r)\b/i, label: 'rm -rf' },
  { re: /\bgit\s+push\b[^|;&]*\s(?:--force(?:-with-lease)?|-f)\b/i, label: 'git push --force' },
  { re: /\bgit\s+reset\s+--hard\b/i, label: 'git reset --hard' },
  { re: /\bdrop\s+(?:table|database|schema)\b/i, label: 'DROP TABLE' },
  { re: /\bremove-item\b[^|;&]*\s-recurse\b/i, label: 'Remove-Item -Recurse' },
  { re: /\brmdir\s+\/s\b/i, label: 'rmdir /s' },
];

/** Dependency installs that add a package. `npm install` alone (restore) is not gated. */
function dependencyInstall(command) {
  const rules = [
    { re: /\b(?:npm|pnpm)\s+(?:install|i|add)\b(.*)/i, label: 'npm install <pkg>' },
    { re: /\b(?:yarn|bun)\s+add\b(.*)/i, label: 'add dependency' },
    { re: /\bpip3?\s+install\b(.*)/i, label: 'pip install <pkg>', skipFlags: ['-r', '--requirement', '-e', '--editable'] },
    { re: /\bcargo\s+add\b(.*)/i, label: 'cargo add' },
    { re: /\bgo\s+get\b(.*)/i, label: 'go get' },
  ];
  for (const rule of rules) {
    const m = command.match(rule.re);
    if (!m) continue;
    const rest = m[1].split(/[|;&]/)[0].trim().split(/\s+/).filter(Boolean);
    if (rule.skipFlags && rest.some((t) => rule.skipFlags.includes(t))) continue;
    if (rest.some((t) => !t.startsWith('-'))) return rule.label;
  }
  return null;
}

/** Read .partnerignore from the repo root. Returns an array of RegExps. */
function loadIgnore(cwd) {
  try {
    const text = fs.readFileSync(path.join(cwd, '.partnerignore'), 'utf8');
    return text
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l && !l.startsWith('#'))
      .map((l) => {
        const g = normalizePath(l);
        if (l.endsWith('/') || l.endsWith('\\')) return { re: globToRegex(g + '/**'), base: false };
        return { re: globToRegex(g), base: !g.includes('/') };
      });
  } catch {
    return [];
  }
}

function isIgnored(rel, ignore) {
  const base = rel.split('/').pop();
  return ignore.some(({ re, base: matchBase }) => re.test(matchBase ? base : rel));
}

/** Classify a tool call. Returns { key, label } if high stakes, else null. */
function classify(input) {
  const tool = input.tool_name;
  const ti = input.tool_input || {};
  const cwd = input.cwd || process.cwd();

  if (tool === 'Bash' || tool === 'PowerShell') {
    const cmd = String(ti.command || '');
    for (const { re, label } of DESTRUCTIVE_COMMANDS) {
      if (re.test(cmd)) return { key: 'cmd:' + cmd.trim(), label };
    }
    const dep = dependencyInstall(cmd);
    if (dep) return { key: 'cmd:' + cmd.trim(), label: dep };
    return null;
  }

  if (tool === 'Write' || tool === 'Edit' || tool === 'MultiEdit') {
    const file = ti.file_path;
    if (!file) return null;
    const rel = relativeTo(file, cwd);
    if (isIgnored(rel, loadIgnore(cwd))) return null;
    const base = rel.split('/').pop();
    if (HIGH_STAKES_BASENAMES.has(base)) return { key: 'file:' + normalizePath(file), label: base };
    for (const { re, label } of HIGH_STAKES_PATH_RULES) {
      if (re.test(rel)) return { key: 'file:' + normalizePath(file), label };
    }
  }
  return null;
}

function stateFile(stateRoot, sessionId) {
  const safe = String(sessionId || 'unknown').replace(/[^A-Za-z0-9_-]/g, '_');
  return path.join(stateRoot, 'partner-' + safe, 'gate.json');
}

function readState(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return {}; }
}

function writeState(file, state) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(state));
}

function decision(kind, reason) {
  return {
    hookSpecificOutput: {
      hookEventName: 'PreToolUse',
      permissionDecision: kind,
      permissionDecisionReason: reason,
    },
  };
}

/** Pure-ish entry point: input JSON in, hook output out. stateRoot is injectable for tests. */
function run(input, stateRoot = os.tmpdir()) {
  try {
    const hit = classify(input);
    if (!hit) return null;

    const file = stateFile(stateRoot, input.session_id);
    const state = readState(file);
    const seen = state[hit.key] || 0;
    state[hit.key] = seen + 1;
    writeState(file, state);

    if (seen === 0) {
      return decision(
        'deny',
        `Partner gate: high-stakes change (${hit.label}). Before retrying, state your strongest objection ` +
          'and at least one alternative, or write "Objection: none" with a reason. ' +
          'If the user disagrees with you, offer the partner-reviewer agent. Then retry; the user will be asked to confirm.'
      );
    }
    return decision('ask', `Partner: high-stakes change (${hit.label}). Confirm you want this.`);
  } catch (err) {
    return { systemMessage: `partner gate failed: ${err && err.message ? err.message : err}` };
  }
}

if (require.main === module) {
  readStdinJson()
    .then((input) => emit(run(input)))
    .catch((err) => emit({ systemMessage: `partner gate failed: ${err && err.message ? err.message : err}` }));
}

module.exports = { run, classify, dependencyInstall };
