const mongoose = require('mongoose');
const crypto = require('crypto');

const { ObjectId } = mongoose.Schema.Types;

const MAX_MEMBERS = 6; // [Suggested] plan: itineraries for 2 to 4 members; max size is [Open]

const memberSchema = new mongoose.Schema({
  userId: { type: ObjectId, ref: 'User', required: true },
  status: { type: String, enum: ['pending', 'accepted', 'declined'], default: 'pending' },
  invitedBy: { type: ObjectId, ref: 'User' },
  joinedAt: Date,
  mutedUntil: { type: Date, default: null }, // chat mute after repeated blocked messages (services/chatMute.js)
}, { _id: false });

const groupSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 60 },
  ownerId: { type: ObjectId, ref: 'User', required: true },
  members: [memberSchema],
  maxMembers: { type: Number, default: MAX_MEMBERS, min: 2, max: MAX_MEMBERS },
  inviteCode: { type: String, unique: true, default: () => crypto.randomBytes(4).toString('hex') },
  regionSlug: String,
  days: { type: Number, min: 1, max: 14 }, // 14 = MAX_DAYS of soloItinerary
  latestItineraryId: { type: ObjectId, ref: 'Itinerary', default: null },
  joinRequests: [{ _id: false, userId: { type: ObjectId, ref: 'User', required: true }, createdAt: { type: Date, default: Date.now } }],
}, { timestamps: true });

groupSchema.index({ 'members.userId': 1 });

groupSchema.path('members').validate(function (members) {
  const ids = members.map((m) => String(m.userId));
  return new Set(ids).size === ids.length;
}, 'Duplicate member');

groupSchema.path('members').validate(function (members) {
  return members.filter((m) => m.status === 'accepted').length <= this.maxMembers;
}, 'Group is full');

// the owner must always be one of the accepted members
groupSchema.path('members').validate(function (members) {
  return members.some((m) => String(m.userId) === String(this.ownerId) && m.status === 'accepted');
}, 'Owner must be an accepted member');

// Builds (does not save) a group whose owner is already an accepted member.
groupSchema.statics.buildForOwner = function (name, ownerId) {
  return new this({
    name,
    ownerId,
    members: [{ userId: ownerId, status: 'accepted', joinedAt: new Date() }],
  });
};

module.exports = mongoose.model('Group', groupSchema);
module.exports.MAX_MEMBERS = MAX_MEMBERS;