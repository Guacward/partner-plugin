'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { run, REMINDER } = require('../plugins/partner/hooks/prompt-submit');

test('reminder is short and well-formed', () => {
  const out = run();
  assert.strictEqual(out.hookSpecificOutput.hookEventName, 'UserPromptSubmit');
  assert.strictEqual(out.hookSpecificOutput.additionalContext, REMINDER);
  assert.ok(REMINDER.split(/\s+/).length < 30);
});
