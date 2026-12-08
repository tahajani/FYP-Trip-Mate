const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { Server } = require('socket.io');
const { io: connect } = require('socket.io-client');
const { attachGroupChat } = require('../socket/groupChat');

const MEMBERS = { G1: ['u1', 'u2'] }; // group G1 has the accepted members u1 and u2; u3 is a stranger
async function start(extra = {}) {
  const server = http.createServer();
  const io = new Server(server);
  const saved = [];
  attachGroupChat(io, {
    verifyToken: (t) => { if (!/^tok-/.test(t)) throw new Error('bad'); return t.slice(4); },
    isAcceptedMember: async (g, u) => (MEMBERS[g] || []).includes(u),
    saveMessage: async (d) => { const m = { ...d, _id: `m${saved.length + 1}`, createdAt: new Date().toISOString() }; saved.push(m); return m; },
    ...extra,
  });
  await new Promise((r) => server.listen(0, r));
  const url = `http://127.0.0.1:${server.address().port}`;
  const clients = [];
  const client = (token) => {
    const c = connect(url, { auth: { token }, reconnection: false, transports: ['websocket'] });
    clients.push(c);
    return c;
  };
  const stop = async () => { clients.forEach((c) => c.close()); io.close(); await new Promise((r) => server.close(r)); };
  return { client, saved, stop };
}
const ready = (c) => new Promise((res, rej) => { c.on('connect', res); c.on('connect_error', rej); });
const emit = (c, ev, body) => new Promise((res) => c.emit(ev, body, res));
const nextMsg = (c) => new Promise((res) => c.once('group:message', res));

test('connection needs a valid token', async () => {
  const s = await start();
  await assert.rejects(ready(s.client(undefined)), /unauthorized/);
  await assert.rejects(ready(s.client('nope')), /unauthorized/);
  await ready(s.client('tok-u1'));
  await s.stop();
});

test('only accepted members can join; a joined member message reaches everybody in the room and is saved', async () => {
  const s = await start();
  const [a, b, x] = [s.client('tok-u1'), s.client('tok-u2'), s.client('tok-u3')];
  await Promise.all([ready(a), ready(b), ready(x)]);
  assert.deepEqual(await emit(x, 'group:join', { groupId: 'G1' }), { ok: false, code: 'not_member', error: 'You are not a member of this group.' });
  assert.equal((await emit(a, 'group:join', { groupId: 'G1' })).ok, true);
  assert.equal((await emit(b, 'group:join', { groupId: 'G1' })).ok, true);
  const gotB = nextMsg(b);
  const gotA = nextMsg(a);
  const r = await emit(a, 'group:message', { groupId: 'G1', text: '  Salam sab  ' });
  assert.equal(r.ok, true);
  const [mb, ma] = await Promise.all([gotB, gotA]);
  assert.equal(mb.text, 'Salam sab');
  assert.equal(mb.senderId, 'u1');
  assert.equal(ma.id, mb.id);
  assert.equal(s.saved.length, 1);
  assert.equal(s.saved[0].text, 'Salam sab');
  await s.stop();
});

test('rejected: empty, too long, not joined, left the group, rate limit, moderation', async () => {
  const s = await start({ rate: { windowMs: 10000, max: 2 }, moderate: async (t) => (/gaali/.test(t) ? { allowed: false, reason: 'Not allowed here' } : { allowed: true }) });
  const a = s.client('tok-u1');
  await ready(a);
  assert.equal((await emit(a, 'group:message', { groupId: 'G1', text: 'hi' })).code, 'not_joined');
  await emit(a, 'group:join', { groupId: 'G1' });
  assert.equal((await emit(a, 'group:message', { groupId: 'G1', text: '   ' })).code, 'empty');
  assert.match((await emit(a, 'group:message', { groupId: 'G1', text: 'x'.repeat(1001) })).error, /1000/);
  const blocked = await emit(a, 'group:message', { groupId: 'G1', text: 'gaali' });
  assert.equal(blocked.code, 'blocked');
  assert.equal(blocked.error, 'Not allowed here');
  assert.equal((await emit(a, 'group:message', { groupId: 'G1', text: 'one' })).ok, true);
  assert.equal((await emit(a, 'group:message', { groupId: 'G1', text: 'three' })).code, 'rate_limited'); // 2 per window
  assert.equal(s.saved.length, 1); // only 'one' was saved; the moderated and the rate-limited ones were not
  await s.stop();
});

test('a member removed from the group after joining can no longer send', async () => {
  const s = await start();
  const a = s.client('tok-u1');
  await ready(a);
  await emit(a, 'group:join', { groupId: 'G1' });
  assert.equal((await emit(a, 'group:message', { groupId: 'G1', text: 'one' })).ok, true);
  MEMBERS.G1 = ['u2']; // u1 leaves the group
  assert.equal((await emit(a, 'group:message', { groupId: 'G1', text: 'two' })).code, 'not_member');
  MEMBERS.G1 = ['u1', 'u2'];
  await s.stop();
});
test('flagged messages are delivered with a mark; blocks can start a mute that stops further messages', async () => {
  let mutedUntil = null;
  const s = await start({
    moderate: async (t) => (/gaali/.test(t) ? { allowed: false, action: 'block', label: 'sexual', reason: 'no' }
      : /bekar/.test(t) ? { allowed: true, action: 'flag', label: 'insult', source: 'rules' } : { allowed: true, action: 'allow' }),
    getMutedUntil: async () => mutedUntil,
    recordBlock: async () => { mutedUntil = new Date(Date.now() + 60000); return mutedUntil; },
  });
  const a = s.client('tok-u1');
  await ready(a);
  await emit(a, 'group:join', { groupId: 'G1' });
  const got = nextMsg(a);
  const f = await emit(a, 'group:message', { groupId: 'G1', text: 'tu bekar' });
  assert.equal(f.ok, true);
  assert.equal(f.flagged, true);
  assert.equal((await got).flagged, true);
  assert.equal(s.saved[0].moderation.flagged, true);
  const b = await emit(a, 'group:message', { groupId: 'G1', text: 'gaali' });
  assert.equal(b.code, 'blocked');
  assert.equal(b.label, 'sexual');
  assert.ok(b.mutedUntil);
  const m = await emit(a, 'group:message', { groupId: 'G1', text: 'hello' });
  assert.equal(m.code, 'muted');
  assert.equal(s.saved.length, 1);
  await s.stop();
});

test('presence: joining and leaving tells everyone who has the chat open', async () => {
  const s = await start();
  const [a, b] = [s.client('tok-u1'), s.client('tok-u2')];
  await Promise.all([ready(a), ready(b)]);
  const ja = await emit(a, 'group:join', { groupId: 'G1' });
  assert.deepEqual(ja.online, ['u1']);
  const seenByA = new Promise((res) => a.on('group:presence', (p) => { if (p.online.length === 2) res(p); }));
  await emit(b, 'group:join', { groupId: 'G1' });
  assert.deepEqual((await seenByA).online.sort(), ['u1', 'u2']);
  const afterLeave = new Promise((res) => a.on('group:presence', (p) => { if (p.online.length === 1) res(p); }));
  b.close(); // closing the app counts as leaving
  assert.deepEqual((await afterLeave).online, ['u1']);
  await s.stop();
});
