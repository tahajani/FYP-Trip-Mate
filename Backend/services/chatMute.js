// services/chatMute.js  "3 blocked messages in 10 minutes -> muted in that group for 15 minutes" [Suggested].
// Counting is in memory (it only has to survive a few minutes); the mute itself is saved on the group member,
// so it survives a restart and the admin panel can see and lift it.
const MUTE_RULE = { limit: 3, windowMs: 10 * 60 * 1000, muteMs: 15 * 60 * 1000 };

function makeBlockCounter(rule = MUTE_RULE, clock = () => Date.now()) {
  const hits = new Map(); // `${groupId}:${userId}` -> [timestamps]
  // returns the end of a NEW mute when this block reaches the limit, else null
  return function count(groupId, userId) {
    const key = `${groupId}:${userId}`;
    const now = clock();
    const recent = (hits.get(key) || []).filter((t) => now - t < rule.windowMs);
    recent.push(now);
    if (recent.length >= rule.limit) {
      hits.delete(key); // start counting again after the mute
      return new Date(now + rule.muteMs);
    }
    hits.set(key, recent);
    return null;
  };
}

module.exports = { MUTE_RULE, makeBlockCounter };