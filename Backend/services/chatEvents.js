// services/chatEvents.js  system messages in the group chat: poll and itinerary updates.
// They are stored like normal messages (kind 'system', no sender) so they stay in the history,
// and pushed live to everyone in the group's chat room.
const room = (groupId) => `group:${groupId}`;
const cityName = (slug) => (slug ? slug.charAt(0).toUpperCase() + slug.slice(1) : 'the trip');
const placeCount = (it) => (it.days || []).reduce((s, d) => s + (d.places || []).length, 0);
const dates = (it) => (it.startDate && it.endDate ? `${it.startDate} to ${it.endDate}` : `${it.dayCount} days`);

// ---------- message texts (pure, tested) ----------
const texts = {
  itineraryCreated: (it) => `New group trip: ${cityName(it.regionSlug)}, ${dates(it)}, ${placeCount(it)} places.`,
  itineraryRegenerated: (it) => `The ${cityName(it.regionSlug)} trip (${dates(it)}) was regenerated with the current members.`,
  itineraryDeleted: (it) => `The ${cityName(it.regionSlug)} trip (${dates(it)}) was deleted.`,
  pollOpened: (poll) => (poll.type === 'fairness'
    ? `Fairness poll: ${poll.question}`
    : `New poll: ${poll.question}`),
  pollClosed: (poll) => {
    const votes = poll.votes || [];
    const counts = poll.options.map((o) => ({ label: o.label, n: votes.filter((v) => v.optionId === o.id).length }));
    const top = Math.max(0, ...counts.map((c) => c.n));
    const leaders = counts.filter((c) => c.n === top && top > 0);
    const result = leaders.length === 1 ? `"${leaders[0].label}" won with ${top} vote${top === 1 ? '' : 's'}` : 'no clear winner';
    return `Poll closed: ${poll.question} Result: ${result}.`;
  },
};

// What a message looks like on the socket and in the history API.
function toWire(m) {
  return {
    id: String(m._id ?? m.id),
    groupId: String(m.groupId),
    senderId: m.senderId ? String(m.senderId) : null,
    text: m.text,
    createdAt: m.createdAt,
    flagged: Boolean(m.moderation && m.moderation.flagged),
    kind: m.kind || 'user',
    meta: m.meta && m.meta.type ? { type: m.meta.type, pollId: m.meta.pollId ? String(m.meta.pollId) : null, itineraryId: m.meta.itineraryId ? String(m.meta.itineraryId) : null } : null,
  };
}

// Saves and broadcasts one system message. Never throws: a chat problem must not break a trip or a poll.
async function postSystemMessage(io, { groupId, text, meta }, deps = {}) {
  try {
    const GroupMessage = deps.GroupMessage || require('../models/GroupMessage');
    const msg = await GroupMessage.create({ groupId, kind: 'system', text, meta });
    if (io) io.to(room(groupId)).emit('group:message', toWire(msg));
    return msg;
  } catch (e) {
    console.error('system message:', e.message);
    return null;
  }
}

module.exports = { texts, toWire, postSystemMessage };