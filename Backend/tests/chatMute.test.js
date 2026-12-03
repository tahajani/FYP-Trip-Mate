// node --test tests/chatMute.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const { makeBlockCounter } = require('../services/chatMute');

test('the third block within the window starts a mute; old blocks are forgotten', () => {
  let now = 0;
  const count = makeBlockCounter({ limit: 3, windowMs: 1000, muteMs: 5000 }, () => now);
  assert.equal(count('g', 'u'), null);
  now = 100; assert.equal(count('g', 'u'), null);
  now = 200; assert.equal(count('g', 'u').getTime(), 5200);
  now = 300; assert.equal(count('g', 'u'), null); // counting starts again after a mute
  now = 5000; assert.equal(count('g', 'other'), null); // per user
  now = 6000; assert.equal(count('g', 'u'), null); // the block at 300 is out of the window
});