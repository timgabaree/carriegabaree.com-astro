import test from 'node:test';
import assert from 'node:assert/strict';
import {changes} from '../WEBSITE-WORKFLOW/indexnow.mjs';
test('IndexNow sends new, changed and removed URLs once', () => {
  const first = {a:'1',b:'2',c:'3'}, next = {a:'1',b:'3',d:'4'};
  assert.deepEqual(changes({}, first), ['a','b','c']);
  assert.deepEqual(changes(first,next), ['b','d','c']);
  assert.deepEqual(changes(next,next), []);
});
