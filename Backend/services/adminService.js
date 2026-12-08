// Pure rules for the admin panel. Routes only load and save documents.
const { HttpError } = require('./groupService');

const same = (a, b) => String(a) === String(b);
const MUTE_OPTIONS = { '1h': 60, '24h': 24 * 60, '7d': 7 * 24 * 60 }; // minutes

// page / limit from the query string, with safe bounds
function paging(query = {}, max = 50) {
  const limit = Math.min(Math.max(parseInt(query.limit, 10) || 20, 1), max);
  const page = Math.max(parseInt(query.page, 10) || 1, 1);
  return { limit, page, skip: (page - 1) * limit };
}

// case-insensitive "contains" search on the given fields; the text is escaped so it is never a regex
function searchFilter(q, fields) {
  const text = String(q || '').trim().slice(0, 60);
  if (!text) return {};
  const rx = new RegExp(text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
  return { $or: fields.map((f) => ({ [f]: rx })) };
}

// PATCH /users/:id body: { suspended?, reason?, role? }
// An admin cannot suspend or demote themselves, so the panel can never lock out its last admin by mistake.
function applyUserUpdate(target, actorId, body = {}) {
  if (same(target._id, actorId)) throw new HttpError(400, 'You cannot change your own account here.');
  const changes = {};
  if (body.suspended !== undefined) {
    if (typeof body.suspended !== 'boolean') throw new HttpError(400, 'suspended must be true or false.');
    target.suspended = body.suspended;
    target.suspendedReason = body.suspended ? String(body.reason || '').trim().slice(0, 200) : '';
    changes.suspended = body.suspended;
  }
  if (body.role !== undefined) {
    if (!['user', 'admin'].includes(body.role)) throw new HttpError(400, 'role must be user or admin.');
    target.role = body.role;
    changes.role = body.role;
  }
  if (!Object.keys(changes).length) throw new HttpError(400, 'Nothing to change.');
  return changes;
}

// POST /moderation/:id body: { action: 'keep' | 'remove', mute?: '1h' | '24h' | '7d' }
// Returns what the route must do next: whether to hide the message and until when to mute the sender.
function reviewMessage(msg, adminId, body = {}, now = new Date()) {
  if (!msg.moderation || !msg.moderation.flagged) throw new HttpError(400, 'This message is not flagged.');
  if (!['keep', 'remove'].includes(body.action)) throw new HttpError(400, 'action must be keep or remove.');
  if (body.mute !== undefined && !MUTE_OPTIONS[body.mute]) throw new HttpError(400, 'mute must be 1h, 24h or 7d.');
  msg.moderation.decision = body.action === 'keep' ? 'kept' : 'removed';
  msg.moderation.reviewedBy = adminId;
  msg.moderation.reviewedAt = now;
  msg.removed = body.action === 'remove';
  const mutedUntil = body.mute ? new Date(now.getTime() + MUTE_OPTIONS[body.mute] * 60000) : null;
  return { removed: msg.removed, mutedUntil };
}

// PATCH /pois/:id body: { name?, avgVisitDuration?, intensity?, needsReview? }  (manual enrichment)
function applyPoiUpdate(poi, body = {}) {
  const changes = {};
  if (body.name !== undefined) {
    const name = String(body.name).trim().replace(/\s+/g, ' ');
    if (name.length < 2 || name.length > 120) throw new HttpError(400, 'The name must be 2 to 120 characters.');
    poi.name = name; changes.name = name;
  }
  if (body.avgVisitDuration !== undefined) {
    const m = Number(body.avgVisitDuration);
    if (!Number.isInteger(m) || m < 10 || m > 480) throw new HttpError(400, 'Visit time must be 10 to 480 minutes.');
    poi.avgVisitDuration = m; changes.avgVisitDuration = m;
  }
  if (body.intensity !== undefined) {
    const x = Number(body.intensity);
    if (!Number.isFinite(x) || x < 0 || x > 1) throw new HttpError(400, 'Intensity must be between 0 and 1.');
    poi.intensity = x; changes.intensity = x;
  }
  if (body.needsReview !== undefined) {
    poi.needsReview = Boolean(body.needsReview);
    if (!poi.needsReview) poi.reviewReason = '';
    changes.needsReview = poi.needsReview;
  }
  if (!Object.keys(changes).length) throw new HttpError(400, 'Nothing to change.');
  return changes;
}

module.exports = { paging, searchFilter, applyUserUpdate, reviewMessage, applyPoiUpdate, MUTE_OPTIONS };
