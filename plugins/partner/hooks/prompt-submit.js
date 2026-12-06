'use strict';

// UserPromptSubmit: one-line reminder so partner behaviour survives long sessions.

const { emit } = require('./lib');

const REMINDER =
  'Partner: objection first, an alternative with every no, change your mind only on new evidence. Log decisions in docs/decisions.md.';

function run() {
  return {
    hookSpecificOutput: {
      hookEventName: 'UserPromptSubmit',
      additionalContext: REMINDER,
    },
  };
}

if (require.main === module) {
  // stdin is not needed; drain it so the parent process never blocks on a full pipe.
  process.stdin.resume();
  process.stdin.on('end', () => emit(run()));
  process.stdin.on('error', () => emit(run()));
}

module.exports = { run, REMINDER };
