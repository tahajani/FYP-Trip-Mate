// mount in server.js: app.use('/api/groups', require('./routes/groupRoutes'));
const express = require('express');
const auth = require('../middleware/auth');
const Group = require('../models/Group');
const User = require('../models/User');
const Itinerary = require('../models/Itinerary');
const GroupMessage = require('../models/GroupMessage');
const GroupPoll = require('../models/GroupPoll');
const { buildCustomPoll, castVote, viewOf } = require('../services/poll');
const { createGroupTrip, regenerateGroupTrip, deleteGroupTrip, tripSummary } = require('../services/tripStore');
const { invite, accept, decline, leave, joinByCode, removeMember, renameGroup, HttpError } = require('../services/groupService');
const Region = require('../models/Region');
const { texts, toWire, postSystemMessage } = require('../services/chatEvents');
// posts a system message into the group chat (never throws)
const announce = (req, groupId, text, meta) => postSystemMessage(req.app.get('io'), { groupId, text, meta });

const router = express.Router();
router.use(auth);
const uid = (req) => String(req.userId);
const mine = (g, id) => g.members.find((m) => String(m.userId) === id);
const count = (g, status) => g.members.filter((m) => m.status === status).length;

function fail(res, err) {
  const status = err instanceof HttpError ? err.status : err.name === 'ValidationError' ? 400 : 500;
  res.status(status).json({ message: err.message });
}

// loads the group; the caller must be accepted or pending (a declined user no longer sees the group)
async function load(req) {
  let g;
  try {
    g = await Group.findById(req.params.id);
  } catch {
    throw new HttpError(400, 'Invalid id');
  }
  if (!g) throw new HttpError(404, 'Group not found.');
  const me = mine(g, uid(req));
  if (!me || me.status === 'declined') throw new HttpError(403, 'You are not a member of this group.');
  return g;
}

// POST /api/groups  { name, regionSlug?, days? }
router.post('/', async (req, res) => {
  try {
    const { name, regionSlug, days } = req.body || {};
    const n = String(name || '').trim();
    if (!n) return res.status(400).json({ message: 'name is required' });
    if (regionSlug !== undefined && typeof regionSlug !== 'string') return res.status(400).json({ message: 'regionSlug must be a string' });
    if (days !== undefined && !(Number.isInteger(days) && days >= 1 && days <= 14)) {
      return res.status(400).json({ message: 'days must be an integer from 1 to 14' });
    }
    const g = Group.buildForOwner(n, uid(req));
    if (regionSlug) g.regionSlug = regionSlug;
    if (days) g.days = days;
    await g.save();
    res.status(201).json(g);
  } catch (err) {
    fail(res, err);
  }
});

// POST /api/groups/join  { code }   join with the group's inviteCode
router.post('/join', async (req, res) => {
  try {
    const code = String((req.body || {}).code || '').trim().toLowerCase();
    if (!code) return res.status(400).json({ message: 'code is required' });
    const g = await Group.findOne({ inviteCode: code });
    if (!g) return res.status(404).json({ message: 'This invite code is not valid.' });
    joinByCode(g, uid(req));
    await g.save();
    res.json({ ok: true, groupId: g._id });
  } catch (err) {
    fail(res, err);
  }
});

// GET /api/groups   my groups and my pending invites (declined ones are hidden)
router.get('/', async (req, res) => {
  try {
    const list = await Group.find({ members: { $elemMatch: { userId: uid(req), status: { $ne: 'declined' } } } }).sort({ updatedAt: -1 });
    res.json(
      list.map((g) => ({
        id: g._id,
        name: g.name,
        regionSlug: g.regionSlug,
        days: g.days,
        myStatus: mine(g, uid(req)).status,
        isOwner: String(g.ownerId) === uid(req),
        acceptedCount: count(g, 'accepted'),
        pendingCount: count(g, 'pending'),
        maxMembers: g.maxMembers,
        hasItinerary: Boolean(g.latestItineraryId),
      }))
    );
  } catch (err) {
    fail(res, err);
  }
});

// GET /api/groups/:id   (inviteCode is shown to the owner only)
router.get('/:id', async (req, res) => {
  try {
    const g = await load(req);
    const isOwner = String(g.ownerId) === uid(req);
    await g.populate('members.userId', 'name email'); // fields not verified: depends on your User model
    const out = g.toObject();
    if (!isOwner) delete out.inviteCode;
    res.json(out);
  } catch (err) {
    fail(res, err);
  }
});

// PATCH /api/groups/:id  { name?, regionSlug? }   (owner only)
// name: rename the group. regionSlug: the city the NEXT itinerary is planned for (earlier trips keep their own city).
router.patch('/:id', async (req, res) => {
  try {
    const g = await load(req);
    if (String(g.ownerId) !== uid(req)) return res.status(403).json({ message: 'Only the group owner can change the group' });
    const { name, regionSlug } = req.body || {};
    if (name === undefined && regionSlug === undefined) return res.status(400).json({ message: 'Send name or regionSlug' });
    if (name !== undefined) renameGroup(g, uid(req), name);
    if (regionSlug !== undefined) {
      const slug = String(regionSlug || '').trim().toLowerCase();
      const region = await Region.findOne({ slug, seeded: true }).select('_id').lean();
      if (!region) return res.status(400).json({ message: `Unknown or not loaded city: ${regionSlug}` });
      g.regionSlug = slug;
    }
    await g.save();
    res.json({ ok: true, name: g.name, regionSlug: g.regionSlug || null });
  } catch (err) {
    fail(res, err);
  }
});

// POST /api/groups/:id/members/:userId/remove   (owner only) remove a member or cancel a pending invite
router.post('/:id/members/:userId/remove', async (req, res) => {
  try {
    const g = await load(req);
    const { wasPending } = removeMember(g, uid(req), String(req.params.userId));
    await g.save();
    res.json({ ok: true, wasPending, acceptedCount: count(g, 'accepted'), pendingCount: count(g, 'pending') });
  } catch (err) {
    fail(res, err);
  }
});

// POST /api/groups/:id/invite  { email }   (owner only)
router.post('/:id/invite', async (req, res) => {
  try {
    const g = await load(req);
        const { userId, email: rawEmail } = req.body || {};
    let target;
    if (userId) {
      if (!require('mongoose').isObjectIdOrHexString(userId)) return res.status(400).json({ message: 'Invalid userId' });
      target = await User.findById(userId).select('_id');
      if (!target) return res.status(404).json({ message: 'User not found.' });
    } else {
      const email = String(rawEmail || '').trim().toLowerCase();
      if (!email) return res.status(400).json({ message: 'userId or email is required' });
      target = await User.findOne({ email }).select('_id');
      if (!target) return res.status(404).json({ message: 'No user has this email.' });
    }
    invite(g, uid(req), target._id);
    await g.save();
    res.json({ ok: true, acceptedCount: count(g, 'accepted'), pendingCount: count(g, 'pending') });
  } catch (err) {
    fail(res, err);
  }
});

router.post('/:id/accept', async (req, res) => {
  try {
    const g = await load(req);
    accept(g, uid(req));
    await g.save();
    res.json({ ok: true });
  } catch (err) {
    fail(res, err);
  }
});

router.post('/:id/decline', async (req, res) => {
  try {
    const g = await load(req);
    decline(g, uid(req));
    await g.save();
    res.json({ ok: true });
  } catch (err) {
    fail(res, err);
  }
});

router.post('/:id/leave', async (req, res) => {
  try {
    const g = await load(req);
    const { deleted } = leave(g, uid(req));
    if (deleted) await g.deleteOne();
    else await g.save();
    res.json({ ok: true, groupDeleted: deleted });
  } catch (err) {
    fail(res, err);
  }
});

// POST /api/groups/:id/itinerary  { startDate, endDate, regionSlug? }   (owner only)
// Builds a NEW group itinerary from the ACCEPTED members. It is added to the group's trip list and becomes the latest.
router.post('/:id/itinerary', async (req, res) => {
  try {
    const g = await load(req);
    if (String(g.ownerId) !== uid(req)) return res.status(403).json({ message: 'Only the owner can generate a group itinerary' });
    const { startDate, endDate, regionSlug } = req.body || {};
    const out = await createGroupTrip(g, { startDate, endDate, regionSlug });
    await announce(req, g._id, texts.itineraryCreated(out.itinerary), { type: 'itinerary_created', itineraryId: out.itinerary._id });
    if (out.pollId) await announceFairnessPoll(req, g._id, out.pollId);
    res.status(201).json(out);
  } catch (err) {
    fail(res, err);
  }
});

// GET /api/groups/:id/itinerary   the latest group itinerary (accepted members only)
router.get('/:id/itinerary', async (req, res) => {
  try {
    const g = await load(req);
    if (mine(g, uid(req)).status !== 'accepted') return res.status(403).json({ message: 'Accept the invite first' });
    if (!g.latestItineraryId) return res.status(404).json({ message: 'No itinerary yet' });
    const it = await Itinerary.findById(g.latestItineraryId);
    if (!it) return res.status(404).json({ message: 'Itinerary not found' });
    res.json(it);
  } catch (err) {
    fail(res, err);
  }
});

// the backend's fairness rule opened a poll: tell the chat
async function announceFairnessPoll(req, groupId, pollId) {
  try {
    const poll = await GroupPoll.findById(pollId).lean();
    if (poll) await announce(req, groupId, texts.pollOpened(poll), { type: 'poll_opened', pollId });
  } catch (e) {
    console.error('poll announce:', e.message);
  }
}

// ---------- the group's trip list ----------

// loads one itinerary of this group (accepted members only)
async function loadGroupTrip(req) {
  const g = await load(req);
  if (mine(g, uid(req)).status !== 'accepted') throw new HttpError(403, 'Accept the invite first');
  if (!/^[0-9a-f]{24}$/i.test(String(req.params.itId))) throw new HttpError(400, 'Invalid itinerary id');
  const it = await Itinerary.findOne({ _id: req.params.itId, groupId: g._id });
  if (!it) throw new HttpError(404, 'Itinerary not found in this group');
  return { g, it, isOwner: String(g.ownerId) === uid(req) };
}

// GET /api/groups/:id/itineraries   every trip of the group, newest first (accepted members only)
router.get('/:id/itineraries', async (req, res) => {
  try {
    const g = await load(req);
    if (mine(g, uid(req)).status !== 'accepted') return res.status(403).json({ message: 'Accept the invite first' });
    const list = await Itinerary.find({ groupId: g._id }).sort({ createdAt: -1 }).lean();
    res.json({
      isOwner: String(g.ownerId) === uid(req),
      latestId: g.latestItineraryId ? String(g.latestItineraryId) : null,
      trips: list.map((it) => tripSummary(it, g.latestItineraryId)),
    });
  } catch (err) {
    fail(res, err);
  }
});

// GET /api/groups/:id/itineraries/:itId   one trip of the group
router.get('/:id/itineraries/:itId', async (req, res) => {
  try {
    const { g, it, isOwner } = await loadGroupTrip(req);
    res.json({ itinerary: it, isOwner, isLatest: String(g.latestItineraryId) === String(it._id) });
  } catch (err) {
    fail(res, err);
  }
});

// POST /api/groups/:id/itineraries/:itId/regenerate   (owner only) same dates and region, current members
router.post('/:id/itineraries/:itId/regenerate', async (req, res) => {
  try {
    const { g, it, isOwner } = await loadGroupTrip(req);
    if (!isOwner) return res.status(403).json({ message: 'Only the owner can regenerate a group itinerary' });
    const out = await regenerateGroupTrip(g, it);
    await announce(req, g._id, texts.itineraryRegenerated(out.itinerary), { type: 'itinerary_regenerated', itineraryId: out.itinerary._id });
    if (out.pollId) await announceFairnessPoll(req, g._id, out.pollId);
    res.json(out);
  } catch (err) {
    fail(res, err);
  }
});

// DELETE /api/groups/:id/itineraries/:itId   (owner only)
router.delete('/:id/itineraries/:itId', async (req, res) => {
  try {
    const { g, it, isOwner } = await loadGroupTrip(req);
    if (!isOwner) return res.status(403).json({ message: 'Only the owner can delete a group itinerary' });
    const latestId = await deleteGroupTrip(g, it);
        await announce(req, g._id, texts.itineraryDeleted(it), { type: 'itinerary_deleted' });
    res.json({ ok: true, latestId: latestId ? String(latestId) : null });
  } catch (err) {
    fail(res, err);
  }
});

// GET /api/groups/:id/messages?before=<ISO date>&limit=50   chat history, oldest first (accepted members only)
router.get('/:id/messages', async (req, res) => {
  try {
    const g = await load(req);
    if (mine(g, uid(req)).status !== 'accepted') return res.status(403).json({ message: 'Accept the invite first.' });
    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 50, 1), 100);
    const q = { groupId: g._id, removed: { $ne: true } }; // messages an admin removed are hidden
    if (req.query.before) {
      const t = new Date(req.query.before);
      if (Number.isNaN(t.getTime())) return res.status(400).json({ message: 'before must be an ISO date' });
      q.createdAt = { $lt: t };
    }
    const rows = await GroupMessage.find(q).sort({ createdAt: -1 }).limit(limit);
    res.json(rows.reverse().map(toWire));
  } catch (err) {
    fail(res, err);
  }
});

const acceptedIds = (g) => g.members.filter((m) => m.status === 'accepted').map((m) => String(m.userId));
const findPoll = async (g, pollId) => {
  try { return await GroupPoll.findOne({ _id: pollId, groupId: g._id }); } catch { return null; } // a malformed id is just "not found"
};

// GET /api/groups/:id/polls -> { isOwner, polls }   open polls first, then the 2 latest closed ones (accepted members only)
router.get('/:id/polls', async (req, res) => {
  try {
    const g = await load(req);
    if (mine(g, uid(req)).status !== 'accepted') return res.status(403).json({ message: 'Accept the invite first.' });
    const rows = await GroupPoll.find({ groupId: g._id }).sort({ createdAt: -1 }).limit(10).lean();
    const shown = [...rows.filter((p) => p.status === 'open'), ...rows.filter((p) => p.status === 'closed').slice(0, 2)];
    res.json({ isOwner: String(g.ownerId) === uid(req), polls: shown.map((p) => viewOf(p, uid(req))) });
  } catch (err) {
    fail(res, err);
  }
});

// POST /api/groups/:id/polls  { question, options: ['A', 'B'] }   owner only, at most 3 open polls
router.post('/:id/polls', async (req, res) => {
  try {
    const g = await load(req);
    if (String(g.ownerId) !== uid(req)) return res.status(403).json({ message: 'Only the group owner can start a poll' });
    if (acceptedIds(g).length < 2) return res.status(400).json({ message: 'A poll needs at least 2 accepted members' });
    let spec;
    try { spec = buildCustomPoll((req.body || {}).question, (req.body || {}).options); } catch (e) { return res.status(400).json({ message: e.message }); }
    if ((await GroupPoll.countDocuments({ groupId: g._id, status: 'open' })) >= 3) {
      return res.status(400).json({ message: 'Close an open poll first (3 open polls at most)' });
    }
    const poll = await GroupPoll.create({ groupId: g._id, createdBy: uid(req), ...spec });
        await announce(req, g._id, texts.pollOpened(poll), { type: 'poll_opened', pollId: poll._id });
    res.status(201).json(viewOf(poll.toObject(), uid(req)));
  } catch (err) {
    fail(res, err);
  }
});

// POST /api/groups/:id/polls/:pollId/vote  { optionId }   accepted members, the vote can be changed while the poll is open
router.post('/:id/polls/:pollId/vote', async (req, res) => {
  try {
    const g = await load(req);
    if (mine(g, uid(req)).status !== 'accepted') return res.status(403).json({ message: 'Accept the invite first.' });
    const poll = await findPoll(g, req.params.pollId);
    if (!poll) return res.status(404).json({ message: 'Poll not found' });
    let out;
    try { out = castVote(poll.toObject(), uid(req), String((req.body || {}).optionId || ''), acceptedIds(g)); } catch (e) { return res.status(400).json({ message: e.message }); }
    poll.votes = out.votes;
    poll.status = out.status;
    if (out.status === 'closed') poll.closedAt = new Date();
    await poll.save();
    res.json(viewOf(poll.toObject(), uid(req)));
  } catch (err) {
    fail(res, err);
  }
});

// POST /api/groups/:id/polls/:pollId/close   owner only
router.post('/:id/polls/:pollId/close', async (req, res) => {
  try {
    const g = await load(req);
    if (String(g.ownerId) !== uid(req)) return res.status(403).json({ message: 'Only the group owner can close a poll' });
    const poll = await findPoll(g, req.params.pollId);
    if (!poll) return res.status(404).json({ message: 'Poll not found' });
    if (poll.status === 'open') {
      poll.status = 'closed';
      poll.closedAt = new Date();
      await poll.save();
            await announce(req, g._id, texts.pollClosed(poll.toObject()), { type: 'poll_closed', pollId: poll._id });
    }
    res.json(viewOf(poll.toObject(), uid(req)));
  } catch (err) {
    fail(res, err);
  }
});

module.exports = router;