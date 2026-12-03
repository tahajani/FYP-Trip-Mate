const express = require('express');
const router = express.Router();
const User = require('../models/User');
const auth = require('../middleware/auth');
const Group = require('../models/Group');
const Itinerary = require('../models/Itinerary');
const { tripRow, matchBetween, sharedGroupCount } = require('../services/profile');

// Interests aur pace save/update (onboarding screen yahi call karegi)
router.put('/profile', auth, async (req, res) => {
  try {
    const { interests, pace } = req.body;
    const user = await User.findByIdAndUpdate(
      req.userId,
      { interests, pace },
      { new: true, runValidators: true }
    );
    if (!user) return res.status(404).json({ message: 'User not found' });
    res.json({
      user: { id: user._id, name: user.name, email: user.email,
              interests: user.interests, pace: user.pace },
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// GET /api/users/:id/profile   (:id = a user id, or "me")
// Everyone sees: name, interests, pace, member since, counts, and how well they match the viewer.
// Only the user themself sees their trip and group history. Email is never shown to others.
router.get('/:id/profile', auth, async (req, res) => {
  try {
    const myId = String(req.userId);
    const targetId = req.params.id === 'me' ? myId : String(req.params.id);
    if (!/^[0-9a-f]{24}$/i.test(targetId)) return res.status(400).json({ message: 'Invalid user id' });
    const isMe = targetId === myId;

    const user = await User.findById(targetId).select('name email interests pace createdAt').lean();
    if (!user) return res.status(404).json({ message: 'User not found' });

    const groups = await Group.find({ 'members.userId': { $in: isMe ? [targetId] : [targetId, myId] } })
      .select('name ownerId members latestItineraryId regionSlug').lean();
    const theirGroups = groups.filter((g) => g.members.some((m) => String(m.userId) === targetId && m.status === 'accepted'));
    const groupIds = theirGroups.map((g) => g._id);
    const trips = await Itinerary.find({ $or: [{ ownerId: targetId, type: 'solo' }, { groupId: { $in: groupIds } }] })
      .sort({ createdAt: -1 }).limit(isMe ? 30 : 200).lean();
    const groupName = (id) => (theirGroups.find((g) => String(g._id) === String(id)) || {}).name || null;

    const out = {
      id: String(user._id),
      name: user.name,
      interests: user.interests || [],
      pace: user.pace,
      memberSince: user.createdAt,
      isMe,
      stats: {
        soloTrips: trips.filter((t) => t.type === 'solo').length,
        groupTrips: trips.filter((t) => t.type === 'group').length,
        groups: theirGroups.length,
        citiesVisited: [...new Set(trips.map((t) => t.regionSlug).filter(Boolean))].length,
      },
    };

    if (isMe) {
      out.email = user.email;
      out.trips = trips.map((t) => tripRow(t, t.groupId ? groupName(t.groupId) : null));
      out.groups = theirGroups.map((g) => ({
        id: String(g._id), name: g.name, isOwner: String(g.ownerId) === targetId,
        members: g.members.filter((m) => m.status === 'accepted').length, regionSlug: g.regionSlug || null,
      }));
    } else {
      const me = await User.findById(myId).select('name interests pace').lean();
      const pool = await User.find({ 'interests.0': { $exists: true } }).select('name interests pace').limit(500).lean();
      const toMember = (u) => ({ id: String(u._id), name: u.name, interests: u.interests || [], pace: u.pace });
      out.match = me ? matchBetween(toMember(me), toMember(user), pool.map(toMember)) : null;
      out.sharedGroups = sharedGroupCount(groups, myId, targetId);
    }
    res.json(out);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

module.exports = router;