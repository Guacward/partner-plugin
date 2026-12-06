'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { run, classify } = require('../plugins/partner/hooks/pre-tool-use');

function tmpDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function edit(file, cwd, session = 's1') {
  return { session_id: session, cwd, tool_name: 'Edit', tool_input: { file_path: file } };
}

function bash(command, session = 's1') {
  return { session_id: session, cwd: '/repo', tool_name: 'Bash', tool_input: { command } };
}

const decisionOf = (out) => out && out.hookSpecificOutput && out.hookSpecificOutput.permissionDecision;

test('package.json: deny first, ask second, reset on new session', () => {
  const state = tmpDir('gate-');
  const input = edit('/repo/package.json', '/repo');
  assert.strictEqual(decisionOf(run(input, state)), 'deny');
  assert.strictEqual(decisionOf(run(input, state)), 'ask');
  assert.strictEqual(decisionOf(run(input, state)), 'ask');
  assert.strictEqual(decisionOf(run(edit('/repo/package.json', '/repo', 's2'), state)), 'deny');
});

test('ordinary source edit passes', () => {
  const state = tmpDir('gate-');
  assert.strictEqual(run(edit('/repo/src/utils.ts', '/repo'), state), null);
});

test('Windows paths are normalised', () => {
  const cwd = 'C:\\Users\\me\\repo';
  assert.ok(classify(edit('C:\\Users\\me\\repo\\migrations\\001.sql', cwd)));
  assert.ok(classify(edit('C:\\Users\\me\\repo\\db\\migrations\\002_add.ts', cwd)));
  assert.ok(classify(edit('C:\\Users\\me\\repo\\src\\auth\\login.ts', cwd)));
  assert.ok(classify(edit('C:\\Users\\me\\repo\\Package.json', cwd)));
  assert.ok(classify(edit('C:\\Users\\me\\repo\\Dockerfile', cwd)));
  assert.strictEqual(classify(edit('C:\\Users\\me\\repo\\src\\author.ts', cwd)), null);
});

test('other high-stakes files', () => {
  for (const f of ['requirements.txt', 'pyproject.toml', 'Cargo.toml', 'go.mod', 'db/schema.prisma', 'seed.sql']) {
    assert.ok(classify(edit('/repo/' + f, '/repo')), f);
  }
});

test('.partnerignore skips listed paths', () => {
  const repo = tmpDir('repo-');
  fs.writeFileSync(path.join(repo, '.partnerignore'), '# comment\nschema.ts\nlegacy/\n');
  assert.strictEqual(classify(edit(path.join(repo, 'src', 'schema.ts'), repo)), null);
  assert.strictEqual(classify(edit(path.join(repo, 'legacy', 'migrations', '1.sql'), repo)), null);
  assert.ok(classify(edit(path.join(repo, 'schema.prisma'), repo)));
});

test('.partnerignore works with Windows-style paths', () => {
  const repo = tmpDir('repo-');
  fs.writeFileSync(path.join(repo, '.partnerignore'), 'src/types/**\r\n');
  const winFile = repo.replace(/\//g, '\\') + '\\src\\types\\schema.ts';
  assert.strictEqual(classify(edit(winFile, repo)), null);
});

test('destructive commands are gated', () => {
  for (const c of [
    'rm -rf dist',
    'rm -fr node_modules',
    'rm -r -f build',
    'git push --force origin main',
    'git push -f',
    'git push --force-with-lease',
    'git reset --hard HEAD~1',
    'psql -c "DROP TABLE users"',
    'Remove-Item -Path build -Recurse -Force',
    'rmdir /s /q build',
  ]) {
    assert.ok(classify(bash(c)), c);
  }
});

test('harmless commands pass', () => {
  for (const c of ['ls -la', 'git push origin main', 'rm file.txt', 'npm install', 'npm ci', 'npm i', 'npm test', 'pip install -r requirements.txt', 'git reset HEAD file']) {
    assert.strictEqual(classify(bash(c)), null, c);
  }
});

test('dependency installs are gated', () => {
  for (const c of ['npm install lodash', 'npm i -D vitest', 'pnpm add zod', 'yarn add react', 'pip install requests', 'cargo add serde', 'go get github.com/x/y']) {
    assert.ok(classify(bash(c)), c);
  }
});

test('internal error allows with a warning', () => {
  const state = tmpDir('gate-');
  // A file where the state directory should be makes mkdir fail.
  fs.writeFileSync(path.join(state, 'partner-boom'), 'x');
  const out = run(edit('/repo/package.json', '/repo', 'boom'), state);
  assert.strictEqual(decisionOf(out), undefined);
  assert.match(out.systemMessage, /partner gate failed/);
});

test('non-gated tools pass', () => {
  const state = tmpDir('gate-');
  assert.strictEqual(run({ session_id: 's', cwd: '/repo', tool_name: 'Read', tool_input: { file_path: '/repo/package.json' } }, state), null);
});

test('PowerShell tool is gated like Bash', () => {
  const state = tmpDir('gate-');
  const ps = (command) => ({ session_id: 'ps', cwd: 'C:\\repo', tool_name: 'PowerShell', tool_input: { command } });
  assert.strictEqual(decisionOf(run(ps('npm install lodash'), state)), 'deny');
  assert.strictEqual(decisionOf(run(ps('npm install lodash'), state)), 'ask');
  assert.ok(classify(ps('Remove-Item -Path build -Recurse -Force')));
  assert.strictEqual(classify(ps('Get-ChildItem')), null);
});
