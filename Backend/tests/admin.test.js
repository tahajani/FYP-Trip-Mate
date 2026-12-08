// node --test tests/admin.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const { paging, searchFilter, applyUserUpdate, reviewMessage, applyPoiUpdate } = require('../services/adminService');
const { HttpError } = require('../services/groupService');

const status = (fn) => { try { fn(); } catch (e) { assert.ok(e instanceof HttpError); return e.status; } return 0; };

test('paging has safe bounds', () => {
  assert.deepEqual(paging({}), { limit: 20, page: 1, skip: 0 });
  assert.deepEqual(paging({ page: '3', limit: '10' }), { limit: 10, page: 3, skip: 20 });
  assert.equal(paging({ limit: '1000' }).limit, 50);
  assert.equal(paging({ page: '-4' }).page, 1);
});

test('search text is escaped, never a regex', () => {
  assert.deepEqual(searchFilter('', ['name']), {});
  const f = searchFilter('a.*(b', ['name', 'email']);
  assert.equal(f.$or.length, 2);
  assert.ok(f.$or[0].name.test('xA.*(By'));
  assert.ok(!f.$or[0].name.test('aXXb'));
});

test('an admin suspends and restores a user, with a reason', () => {
  const u = { _id: 'u1', suspended: false };
  assert.deepEqual(applyUserUpdate(u, 'admin', { suspended: true, reason: '  spam  ' }), { suspended: true });
  assert.equal(u.suspendedReason, 'spam');
  applyUserUpdate(u, 'admin', { suspended: false });
  assert.equal(u.suspended, false);
  assert.equal(u.suspendedReason, '');
});

test('an admin cannot change their own account; bad input is refused', () => {
  assert.equal(status(() => applyUserUpdate({ _id: 'a' }, 'a', { suspended: true })), 400);
  assert.equal(status(() => applyUserUpdate({ _id: 'u' }, 'a', { role: 'owner' })), 400);
  assert.equal(status(() => applyUserUpdate({ _id: 'u' }, 'a', { suspended: 'yes' })), 400);
  assert.equal(status(() => applyUserUpdate({ _id: 'u' }, 'a', {})), 400);
});

test('reviewing a flagged message: keep, or remove and mute the sender', () => {
  const now = new Date('2026-12-01T10:00:00Z');
  const kept = { moderation: { flagged: true } };
  assert.deepEqual(reviewMessage(kept, 'admin', { action: 'keep' }, now), { removed: false, mutedUntil: null });
  assert.equal(kept.moderation.decision, 'kept');

  const bad = { moderation: { flagged: true } };
  const r = reviewMessage(bad, 'admin', { action: 'remove', mute: '24h' }, now);
  assert.equal(r.removed, true);
  assert.equal(bad.removed, true);
  assert.equal(bad.moderation.decision, 'removed');
  assert.equal(r.mutedUntil.toISOString(), '2026-12-02T10:00:00.000Z');
});

test('only flagged messages can be reviewed, with a known action and mute', () => {
  assert.equal(status(() => reviewMessage({ moderation: { flagged: false } }, 'a', { action: 'keep' })), 400);
  assert.equal(status(() => reviewMessage({ moderation: { flagged: true } }, 'a', { action: 'ban' })), 400);
  assert.equal(status(() => reviewMessage({ moderation: { flagged: true } }, 'a', { action: 'remove', mute: '1y' })), 400);
});

test('POI enrichment validates the values and clears the review flag', () => {
  const p = { name: 'x', needsReview: true, reviewReason: 'no name' };
  const c = applyPoiUpdate(p, { name: '  Lahore   Fort ', avgVisitDuration: 90, intensity: 0.4, needsReview: false });
  assert.deepEqual(c, { name: 'Lahore Fort', avgVisitDuration: 90, intensity: 0.4, needsReview: false });
  assert.equal(p.reviewReason, '');
  assert.equal(status(() => applyPoiUpdate({}, { avgVisitDuration: 5 })), 400);
  assert.equal(status(() => applyPoiUpdate({}, { intensity: 2 })), 400);
  assert.equal(status(() => applyPoiUpdate({}, { name: 'a' })), 400);
});
