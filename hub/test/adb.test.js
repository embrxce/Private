import { test } from 'node:test';
import assert from 'node:assert/strict';
import { escapeInputText } from '../src/adb.js';

test('escapes shell metacharacters and spaces for input text', () => {
  assert.equal(escapeInputText('a b'), 'a%sb');
  assert.equal(escapeInputText('x;rm -rf /'), 'x\\;rm%s-rf%s/');
  assert.equal(escapeInputText('$(id)'), '\\$\\(id\\)');
  assert.equal(escapeInputText('50%'), '50\\%');
});
