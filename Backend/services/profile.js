// services/profile.js  pure helpers for the user profile screen (no database).
const { suggestCompanions } = require('./companionMatching');

const placeCount = (it) => (it.days || []).reduce((s, d) => s + (d.places || []).length, 0);

// One trip in the history list.
function tripRow(it, groupName = null) {
  return {
    id: String(it._id),
    type: it.type,
    groupId: it.groupId ? String(it.groupId) : null,
    groupName,
    regionSlug: it.regionSlug || null,
    startDate: it.startDate || null,
    endDate: it.endDate || null,
    dayCount: it.dayCount,
    placeCount: placeCount(it),
    createdAt: it.createdAt,
  };
}

// How well two users match, with the same TF-IDF + cosine as the companion suggestions.
// allUsers = the population the idf is computed on (same as GET /api/matches). Returns null if one has no interests.
function matchBetween(me, other, allUsers) {
  if (!me.interests?.length || !other.interests?.length) return null;
  const others = [other, ...allUsers.filter((u) => String(u.id) !== String(other.id) && String(u.id) !== String(me.id))];
  const hit = suggestCompanions(me, others, { threshold: 0, limit: others.length }).find((r) => r.userId === String(other.id));
  return hit ? { score: hit.score, sharedInterests: hit.sharedInterests, isCompanion: hit.score >= 0.6 - 1e-9 } : null;
}

// Trips and groups shared by two users count groups both are accepted in.
function sharedGroupCount(groups, a, b) {
  const accepted = (g, id) => g.members.some((m) => String(m.userId) === String(id) && m.status === 'accepted');
  return groups.filter((g) => accepted(g, a) && accepted(g, b)).length;
}

module.exports = { tripRow, matchBetween, sharedGroupCount, placeCount };
