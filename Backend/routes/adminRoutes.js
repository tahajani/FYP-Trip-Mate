// Admin panel API (proposal module 9): dashboard numbers, users, groups, flagged chat messages and POI review.
// Every route needs a logged-in user with role 'admin' (see scripts/makeAdmin.js for the first admin).
const express = require('express');
const auth = require('../middleware/auth');
const admin = require('../middleware/admin');
const User = require('../models/User');
const Group = require('../models/Group');
const GroupMessage = require('../models/GroupMessage');
const GroupPoll = require('../models/GroupPoll');
const Itinerary = require('../models/Itinerary');
const Poi = require('../models/Poi');
const Region = require('../models/Region');
const { paging, searchFilter, applyUserUpdate, reviewMessage, applyPoiUpdate } = require('../services/adminService');

const router = express.Router();
router.use(auth, admin);

const fail = (res, err) => res.status(err.status || 500).json({ message: err.status ? err.message : 'Something went wrong on the server.' });
const DAY = 86400000;

// GET /api/admin/stats   numbers for the dashboard
router.get('/stats', async (req, res) => {
  try {
    const weekAgo = new Date(Date.now() - 7 * DAY);
    const [users, suspended, newUsers, groups, soloTrips, groupTrips, messages, flaggedPending, pois, poisToReview] = await Promise.all([
      User.countDocuments(),
      User.countDocuments({ suspended: true }),
      User.countDocuments({ createdAt: { $gte: weekAgo } }),
      Group.countDocuments(),
      Itinerary.countDocuments({ groupId: null }),
      Itinerary.countDocuments({ groupId: { $ne: null } }),
      GroupMessage.countDocuments({ kind: { $ne: 'system' } }),
      GroupMessage.countDocuments({ 'moderation.flagged': true, 'moderation.decision': { $nin: ['kept', 'removed'] } }),
      Poi.countDocuments(),
      Poi.countDocuments({ needsReview: true }),
    ]);
    res.json({ users, suspended, newUsers, groups, soloTrips, groupTrips, messages, flaggedPending, pois, poisToReview });
  } catch (err) { fail(res, err); }
});

// GET /api/admin/users?q=&page=&limit=
router.get('/users', async (req, res) => {
  try {
    const { limit, page, skip } = paging(req.query);
    const filter = searchFilter(req.query.q, ['name', 'email']);
    const [rows, total] = await Promise.all([
      User.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit)
        .select('name email role suspended suspendedReason interests pace googleId facebookId createdAt').lean(),
      User.countDocuments(filter),
    ]);
    res.json({
      total, page, limit,
      users: rows.map((u) => ({
        id: String(u._id), name: u.name, email: u.email, role: u.role || 'user',
        suspended: Boolean(u.suspended), suspendedReason: u.suspendedReason || '',
        interests: u.interests || [], pace: u.pace,
        provider: u.googleId ? 'google' : u.facebookId ? 'facebook' : 'email',
        createdAt: u.createdAt,
      })),
    });
  } catch (err) { fail(res, err); }
});

// PATCH /api/admin/users/:id   { suspended?, reason?, role? }
router.patch('/users/:id', async (req, res) => {
  try {
    const target = await User.findById(req.params.id).catch(() => null);
    if (!target) return res.status(404).json({ message: 'User not found.' });
    const changes = applyUserUpdate(target, req.userId, req.body);
    await target.save();
    res.json({ ok: true, changes });
  } catch (err) { fail(res, err); }
});

// GET /api/admin/groups?q=&page=&limit=
router.get('/groups', async (req, res) => {
  try {
    const { limit, page, skip } = paging(req.query);
    const filter = searchFilter(req.query.q, ['name', 'regionSlug']);
    const [rows, total] = await Promise.all([
      Group.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).populate('ownerId', 'name email').lean(),
      Group.countDocuments(filter),
    ]);
    const ids = rows.map((g) => g._id);
    const [trips, flagged] = await Promise.all([
      Itinerary.aggregate([{ $match: { groupId: { $in: ids } } }, { $group: { _id: '$groupId', n: { $sum: 1 } } }]),
      GroupMessage.aggregate([{ $match: { groupId: { $in: ids }, 'moderation.flagged': true } }, { $group: { _id: '$groupId', n: { $sum: 1 } } }]),
    ]);
    const count = (list) => Object.fromEntries(list.map((r) => [String(r._id), r.n]));
    const tripsBy = count(trips);
    const flaggedBy = count(flagged);
    res.json({
      total, page, limit,
      groups: rows.map((g) => ({
        id: String(g._id), name: g.name, city: g.regionSlug || null,
        owner: g.ownerId ? { id: String(g.ownerId._id), name: g.ownerId.name, email: g.ownerId.email } : null,
        members: g.members.filter((m) => m.status === 'accepted').length,
        pending: g.members.filter((m) => m.status === 'pending').length,
        trips: tripsBy[String(g._id)] || 0,
        flaggedMessages: flaggedBy[String(g._id)] || 0,
        createdAt: g.createdAt,
      })),
    });
  } catch (err) { fail(res, err); }
});

// DELETE /api/admin/groups/:id   removes the group with its chat, polls and group trips
router.delete('/groups/:id', async (req, res) => {
  try {
    const g = await Group.findById(req.params.id).catch(() => null);
    if (!g) return res.status(404).json({ message: 'Group not found.' });
    await Promise.all([
      GroupMessage.deleteMany({ groupId: g._id }),
      GroupPoll.deleteMany({ groupId: g._id }),
      Itinerary.deleteMany({ groupId: g._id }),
    ]);
    await g.deleteOne();
    const io = req.app.get('io');
    if (io) io.to(`group:${g._id}`).emit('group:deleted', { groupId: String(g._id) });
    res.json({ ok: true });
  } catch (err) { fail(res, err); }
});

// GET /api/admin/moderation?status=pending|reviewed&page=&limit=   flagged chat messages
router.get('/moderation', async (req, res) => {
  try {
    const { limit, page, skip } = paging(req.query);
    const reviewed = req.query.status === 'reviewed';
    const filter = {
      'moderation.flagged': true,
      'moderation.decision': reviewed ? { $in: ['kept', 'removed'] } : { $nin: ['kept', 'removed'] },
    };
    const [rows, total] = await Promise.all([
      GroupMessage.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit)
        .populate('senderId', 'name email').populate('groupId', 'name').lean(),
      GroupMessage.countDocuments(filter),
    ]);
    res.json({
      total, page, limit,
      messages: rows.map((m) => ({
        id: String(m._id), text: m.text, createdAt: m.createdAt,
        label: m.moderation.label || null, score: m.moderation.score ?? null, source: m.moderation.source || null,
        decision: m.moderation.decision || 'pending', reviewedAt: m.moderation.reviewedAt || null,
        sender: m.senderId ? { id: String(m.senderId._id), name: m.senderId.name, email: m.senderId.email } : null,
        group: m.groupId ? { id: String(m.groupId._id), name: m.groupId.name } : null,
      })),
    });
  } catch (err) { fail(res, err); }
});

// POST /api/admin/moderation/:id   { action: 'keep' | 'remove', mute?: '1h' | '24h' | '7d' }
router.post('/moderation/:id', async (req, res) => {
  try {
    const msg = await GroupMessage.findById(req.params.id).catch(() => null);
    if (!msg) return res.status(404).json({ message: 'Message not found.' });
    const { removed, mutedUntil } = reviewMessage(msg, req.userId, req.body);
    await msg.save();
    if (mutedUntil && msg.senderId) {
      await Group.updateOne(
        { _id: msg.groupId, 'members.userId': msg.senderId },
        { $set: { 'members.$.mutedUntil': mutedUntil } }
      );
    }
    const io = req.app.get('io');
    if (io && removed) io.to(`group:${msg.groupId}`).emit('group:message:removed', { id: String(msg._id), groupId: String(msg.groupId) });
    res.json({ ok: true, decision: msg.moderation.decision, mutedUntil });
  } catch (err) { fail(res, err); }
});

// GET /api/admin/pois?city=&review=1&q=&page=&limit=   places from the seeding pipeline
router.get('/pois', async (req, res) => {
  try {
    const { limit, page, skip } = paging(req.query);
    const filter = { ...searchFilter(req.query.q, ['name', 'kind']) };
    if (req.query.review === '1') filter.needsReview = true;
    if (req.query.city) {
      const region = await Region.findOne({ slug: String(req.query.city) }).select('_id').lean();
      filter.regionId = region ? region._id : null;
    }
    const [rows, total, regions] = await Promise.all([
      Poi.find(filter).sort({ needsReview: -1, name: 1 }).skip(skip).limit(limit)
        .select('name kind avgVisitDuration intensity needsReview reviewReason regionId location').lean(),
      Poi.countDocuments(filter),
      Region.find().select('name slug').lean(),
    ]);
    const regionName = Object.fromEntries(regions.map((r) => [String(r._id), r.name]));
    res.json({
      total, page, limit,
      cities: regions.map((r) => ({ slug: r.slug, name: r.name })),
      pois: rows.map((p) => ({
        id: String(p._id), name: p.name || '(no name)', kind: p.kind || null, city: regionName[String(p.regionId)] || null,
        avgVisitDuration: p.avgVisitDuration ?? null, intensity: p.intensity ?? null,
        needsReview: Boolean(p.needsReview), reviewReason: p.reviewReason || '',
        lat: p.location?.coordinates?.[1] ?? null, lon: p.location?.coordinates?.[0] ?? null,
      })),
    });
  } catch (err) { fail(res, err); }
});

// PATCH /api/admin/pois/:id   { name?, avgVisitDuration?, intensity?, needsReview? }
router.patch('/pois/:id', async (req, res) => {
  try {
    const poi = await Poi.findById(req.params.id).catch(() => null);
    if (!poi) return res.status(404).json({ message: 'Place not found.' });
    const changes = applyPoiUpdate(poi, req.body);
    await poi.save();
    res.json({ ok: true, changes });
  } catch (err) { fail(res, err); }
});

module.exports = router;
