const mongoose = require('mongoose');

const { ObjectId } = mongoose.Schema.Types;
const MAX_TEXT = 1000;

const groupMessageSchema = new mongoose.Schema(
  {
    groupId: { type: ObjectId, ref: 'Group', required: true },
        // 'user' = written by a member; 'system' = a poll or itinerary update posted by the server (no sender)
    kind: { type: String, enum: ['user', 'system'], default: 'user' },
    senderId: { type: ObjectId, ref: 'User', required: function () { return this.kind !== 'system'; } },
    meta: {
      type: { type: String, enum: ['itinerary_created', 'itinerary_regenerated', 'itinerary_deleted', 'poll_opened', 'poll_closed'] },
      pollId: { type: ObjectId, ref: 'GroupPoll' },
      itineraryId: { type: ObjectId, ref: 'Itinerary' },
    },
    text: { type: String, required: true, trim: true, maxlength: MAX_TEXT },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);
groupMessageSchema.index({ groupId: 1, createdAt: -1 }); // history: newest first, per group

module.exports = mongoose.model('GroupMessage', groupMessageSchema);
module.exports.MAX_TEXT = MAX_TEXT;