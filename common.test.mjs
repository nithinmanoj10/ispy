// Run with: node --test
import test from 'node:test';
import assert from 'node:assert/strict';
import { splitPrompt } from './common.js';

test('splits a prompt into a name and a description at the first colon', () => {
  assert.deepEqual(splitPrompt('Album Cover : The shot: tonight'), { name: 'Album Cover', detail: 'The shot: tonight' });
  assert.deepEqual(splitPrompt('Dancing at 10:30'), { name: 'Dancing at 10:30', detail: '' });
});
