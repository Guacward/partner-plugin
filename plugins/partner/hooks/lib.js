'use strict';

// Shared helpers for the partner hooks. Node built-ins only.

/** Read all of stdin and parse it as JSON. Returns {} on empty or invalid input. */
function readStdinJson() {
  return new Promise((resolve) => {
    let data = '';
    process.stdin.setEncoding('utf8');
    process.stdin.on('data', (chunk) => { data += chunk; });
    process.stdin.on('end', () => {
      try { resolve(data.trim() ? JSON.parse(data) : {}); } catch { resolve({}); }
    });
    process.stdin.on('error', () => resolve({}));
  });
}

/** Normalise a path for matching: forward slashes, lower case, no trailing slash. */
function normalizePath(p) {
  if (typeof p !== 'string') return '';
  return p.replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
}

/** Path of `file` relative to `cwd`, both normalised. Returns the normalised file path if it is outside cwd. */
function relativeTo(file, cwd) {
  const f = normalizePath(file);
  const c = normalizePath(cwd);
  if (c && f.startsWith(c + '/')) return f.slice(c.length + 1);
  return f;
}

/** Convert a simple glob (supports **, *, ?) to an anchored RegExp. */
function globToRegex(glob) {
  let re = '';
  for (let i = 0; i < glob.length; i++) {
    const ch = glob[i];
    if (ch === '*') {
      if (glob[i + 1] === '*') {
        // "**/" matches zero or more directories; a bare "**" matches anything.
        if (glob[i + 2] === '/') { re += '(?:.*/)?'; i += 2; } else { re += '.*'; i += 1; }
      } else {
        re += '[^/]*';
      }
    } else if (ch === '?') {
      re += '[^/]';
    } else {
      re += ch.replace(/[.+^${}()|[\]\\]/g, '\\$&');
    }
  }
  return new RegExp('^' + re + '$');
}

/** Write a hook's JSON output to stdout and exit 0. */
function emit(output) {
  if (output) process.stdout.write(JSON.stringify(output));
  process.exit(0);
}

module.exports = { readStdinJson, normalizePath, relativeTo, globToRegex, emit };
