// Realtime group chat. Everything that touches the database or JWT is passed in (see server.js), so it is easy to test.
//   client -> server: 'group:join' {groupId}, 'group:leave' {groupId}, 'group:message' {groupId, text}   (all with an ack callback)
//   server -> client: 'group:message' {id, groupId, senderId, text, createdAt, flagged}
//
// Every failed ack is { ok: false, code, error } so the app can show the right notice:
//   code: 'empty' | 'too_long' | 'not_joined' | 'not_member' | 'rate_limited' | 'blocked' | 'muted' | 'server'
//   'blocked' also carries label ('sexual' | 'abuse' | 'threat') and, when this message caused a mute, mutedUntil
//   'muted' carries mutedUntil (ISO date)
// A message that moderation flags is delivered and acked { ok: true, id, flagged: true, label }.
const MAX_TEXT = 1000;
const RATE = { windowMs: 10000, max: 10 }; // at most 10 messages per 10 seconds per connection

function attachGroupChat(io, {
  verifyToken, isAcceptedMember, saveMessage, moderate = null, rate = RATE,
  getMutedUntil = async () => null, // (groupId, userId) -> Date | null
  recordBlock = async () => null, // (groupId, userId) -> Date | null: the end of a mute this block started
}) {
  const room = (groupId) => `group:${groupId}`;
    // presence: groupId -> Map(userId -> number of open connections), so a user with two devices stays online
  const presence = new Map();
  const onlineOf = (groupId) => [...(presence.get(String(groupId)) || new Map()).keys()];
  const sendPresence = (groupId) => io.to(room(groupId)).emit('group:presence', { groupId: String(groupId), online: onlineOf(groupId) });
  function markOnline(groupId, userId) {
    const g = presence.get(String(groupId)) || new Map();
    g.set(userId, (g.get(userId) || 0) + 1);
    presence.set(String(groupId), g);
  }
  function markOffline(groupId, userId) {
    const g = presence.get(String(groupId));
    if (!g || !g.has(userId)) return;
    const n = g.get(userId) - 1;
    if (n > 0) g.set(userId, n); else g.delete(userId);
    if (g.size === 0) presence.delete(String(groupId));
  }

  // the client connects with io(url, { auth: { token } })
  io.use(async (socket, next) => {
    try {
      const token = socket.handshake.auth && socket.handshake.auth.token;
      if (!token) throw new Error('no token');
      socket.data.userId = String(await verifyToken(token));
      next();
    } catch {
      next(new Error('unauthorized'));
    }
  });

  io.on('connection', (socket) => {
    const userId = socket.data.userId;
    const sentAt = [];
    const reply = (ack, body) => typeof ack === 'function' && ack(body);
    const no = (ack, code, error, extra = {}) => reply(ack, { ok: false, code, error, ...extra });

    socket.on('group:join', async (payload, ack) => {
      try {
        const groupId = payload && payload.groupId;
        if (!groupId || !(await isAcceptedMember(groupId, userId))) return no(ack, 'not_member', 'You are not a member of this group.');
                const already = socket.rooms.has(room(groupId));
        await socket.join(room(groupId));
        if (!already) markOnline(groupId, userId);
        sendPresence(groupId);
        const mutedUntil = await getMutedUntil(groupId, userId);
        reply(ack, {
          ok: true, online: onlineOf(groupId),
          ...(mutedUntil && new Date(mutedUntil) > new Date() ? { mutedUntil: new Date(mutedUntil).toISOString() } : {}),
        });
      } catch {
        no(ack, 'server', 'Something went wrong on the server.');
      }
    });

        socket.on('group:leave', async (payload, ack) => {
      const groupId = payload && payload.groupId;
      if (groupId && socket.rooms.has(room(groupId))) {
        await socket.leave(room(groupId));
        markOffline(groupId, userId);
        sendPresence(groupId);
      }
      reply(ack, { ok: true });
    });

    // closing the app or losing the connection: offline in every group chat this connection had open
    socket.on('disconnecting', () => {
      for (const r of socket.rooms) {
        if (!r.startsWith('group:')) continue;
        const groupId = r.slice('group:'.length);
        markOffline(groupId, userId);
        socket.to(r).emit('group:presence', { groupId, online: onlineOf(groupId) });
      }
    });

    socket.on('group:message', async (payload, ack) => {
      try {
        const { groupId, text } = payload || {};
        const clean = String(text ?? '').trim();
        if (!clean) return no(ack, 'empty', 'Write something before sending.');
        if (clean.length > MAX_TEXT) return no(ack, 'too_long', `A message can be at most ${MAX_TEXT} characters.`);
        if (!groupId || !socket.rooms.has(room(groupId))) return no(ack, 'not_joined', 'Join the group chat first.');

        const now = Date.now();
        while (sentAt.length && now - sentAt[0] > rate.windowMs) sentAt.shift();
        if (sentAt.length >= rate.max) return no(ack, 'rate_limited', 'You are sending messages too fast. Wait a few seconds.');
        sentAt.push(now);

        // a member may have left (or been removed from) the group after joining the room
        if (!(await isAcceptedMember(groupId, userId))) {
          await socket.leave(room(groupId));
          markOffline(groupId, userId);
          sendPresence(groupId);
          return no(ack, 'not_member', 'You are not a member of this group.');
        }

        const mutedUntil = await getMutedUntil(groupId, userId);
        if (mutedUntil && new Date(mutedUntil) > new Date()) {
          return no(ack, 'muted', 'You are muted in this group for a while.', { mutedUntil: new Date(mutedUntil).toISOString() });
        }

        let flag = null;
        if (moderate) {
          const verdict = await moderate(clean);
          if (verdict && verdict.allowed === false) {
            const until = await recordBlock(groupId, userId);
            return no(ack, 'blocked', verdict.reason || 'This message goes against the community rules.', {
              label: verdict.label || 'abuse',
              ...(until ? { mutedUntil: new Date(until).toISOString() } : {}),
            });
          }
          // flagged: delivered as normal, but stored with a mark so the admin can review it
          if (verdict && verdict.action === 'flag') {
            flag = { flagged: true, label: verdict.label, source: verdict.source, ...(verdict.score != null ? { score: verdict.score } : {}) };
          }
        }

        const msg = await saveMessage({ groupId, senderId: userId, text: clean, ...(flag ? { moderation: flag } : {}) });
        const out = {
          id: String(msg._id ?? msg.id), groupId: String(groupId), senderId: userId,
          text: msg.text ?? clean, createdAt: msg.createdAt, flagged: Boolean(flag),  kind: 'user', meta: null,
        };
        io.to(room(groupId)).emit('group:message', out);
        reply(ack, { ok: true, id: out.id, ...(flag ? { flagged: true, label: flag.label } : {}) });
      } catch {
        no(ack, 'server', 'Something went wrong on the server.');
      }
    });
  });
}

module.exports = { attachGroupChat, MAX_TEXT };