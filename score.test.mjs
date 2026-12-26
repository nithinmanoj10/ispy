// Run with: node --test
import test from 'node:test';
import assert from 'node:assert/strict';
import { rank } from './score.js';
import { splitPrompt } from './common.js';

test('ranks by points, then by who finished first', () => {
  const players = [{ id: 'a', name: 'Ann' }, { id: 'b', name: 'Bob' }, { id: 'c', name: 'Cy' }, { id: 'd', name: 'Di' }];
  const prompts = [{ id: 1, points: 10 }, { id: 2, points: 25 }];
  const at = (player_id, prompt_id, created_at) => ({ player_id, prompt_id, created_at });
  const out = rank(players, prompts, [
    at('a', 1, '2026-01-01T10:05'), at('b', 1, '2026-01-01T10:01'), at('c', 2, '2026-01-01T10:09'),
    at('unknown', 1, '2026-01-01T10:00'),
  ]);
  assert.deepEqual(out.map(r => [r.id, r.score, r.photos]), [['c', 25, 1], ['b', 10, 1], ['a', 10, 1], ['d', 0, 0]]);
});

test('splits a prompt into a name and a description at the first colon', () => {
  assert.deepEqual(splitPrompt('Album Cover : The shot: tonight'), { name: 'Album Cover', detail: 'The shot: tonight' });
  assert.deepEqual(splitPrompt('Dancing at 10:30'), { name: 'Dancing at 10:30', detail: '' });
});
