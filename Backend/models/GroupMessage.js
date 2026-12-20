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
            type: { type: String, enum: ['itinerary_created', 'itinerary_regenerated', 'itinerary_deleted', 'poll_opened', 'poll_closed', 'member_joined'] },
      pollId: { type: ObjectId, ref: 'GroupPoll' },
      itineraryId: { type: ObjectId, ref: 'Itinerary' },
    },
    text: { type: String, required: true, trim: true, maxlength: MAX_TEXT },
    // set when moderation let the message through but marked it for the admin (flagged = delivered, under review)
    moderation: {
      flagged: { type: Boolean, default: false },
      label: String, // 'abuse' (ML) or 'insult' (directed insult rule)
      score: Number, // ML probability of abuse, when the ML service answered
      source: String, // 'ml' | 'rules'
      // admin review: pending until an admin keeps or removes it
      decision: { type: String, enum: ['pending', 'kept', 'removed'], default: undefined },
      reviewedBy: { type: ObjectId, ref: 'User' },
      reviewedAt: Date,
    },
    removed: { type: Boolean, default: false }, // removed by an admin: hidden from the chat history
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);
groupMessageSchema.index({ groupId: 1, createdAt: -1 }); // history: newest first, per group

module.exports = mongoose.model('GroupMessage', groupMessageSchema);
module.exports.MAX_TEXT = MAX_TEXT;