// mount in server.js: app.use('/api/agent', require('./routes/agentRoutes'));
const express = require('express');
const auth = require('../middleware/auth');
const User = require('../models/User');
const AgentChat = require('../models/AgentChat');
const { buildTools, runAgent, systemPrompt } = require('../services/agent');
const { cleanReply, cleanMessages } = require('../services/replyFormat');
const MAX_MSG_CHARS = 6500;      // one message (the user's text or an earlier assistant reply)
const MAX_HISTORY_CHARS = 24000; // total text sent to the model, older messages are dropped first (keeps it under the LLM token limits)
const router = express.Router();
router.use(auth);

// simple limiter: 10 messages per minute per user (the Groq free tier has its own limits)
const hits = new Map();
function limited(id) {
  const now = Date.now();
  const recent = (hits.get(id) || []).filter((t) => now - t < 60000);
  if (recent.length >= 10) { hits.set(id, recent); return true; }
  recent.push(now);
  hits.set(id, recent);
  return false;
}

// POST /api/agent/chat  { messages: [{ role: 'user'|'assistant', content }], groupId? }   -> { reply }
router.post('/chat', async (req, res) => {
  try {
    if (!process.env.GROQ_API_KEY || !process.env.GROQ_MODEL) {
      return res.status(503).json({ message: 'Assistant is not configured (set GROQ_API_KEY and GROQ_MODEL in .env)' });
    }
    const { messages, groupId } = req.body || {};
    if (!Array.isArray(messages) || messages.length === 0 || messages.length > 20) {
      return res.status(400).json({ message: 'messages must be an array of 1 to 20 items' });
    }
    const clean = [];
    for (const m of messages) {
      const text = typeof (m && m.content) === 'string' ? m.content.trim() : '';
            if (!m || !['user', 'assistant'].includes(m.role) || !text || text.length > MAX_MSG_CHARS) {
        return res.status(400).json({ message: `each message needs role user/assistant and 1 to ${MAX_MSG_CHARS} characters of text` });
      }
      clean.push({ role: m.role, content: text });
    }
    if (clean[clean.length - 1].role !== 'user') return res.status(400).json({ message: 'the last message must be from the user' });
    if (limited(String(req.userId))) return res.status(429).json({ message: 'Too many messages, wait a minute' });

    const u = await User.findById(req.userId).select('name interests pace').lean(); // field names verified by the matching routes
    if (!u) return res.status(404).json({ message: 'User not found.' });
    const user = { id: String(u._id), name: u.name, interests: u.interests || [], pace: u.pace };
        // keep the newest messages that fit the budget (always at least the last one)
    const kept = [];
    let total = 0;
    for (let i = clean.length - 1; i >= 0; i--) {
      total += clean[i].content.length;
      if (total > MAX_HISTORY_CHARS && kept.length > 0) break;
      kept.unshift(clean[i]);
    }
    const impl = buildTools({ user, ctx: { groupId: groupId ? String(groupId) : null } });
            const out = await runAgent({ messages: kept, impl, system: systemPrompt(user) });
    const reply = cleanReply(out.reply).slice(0, 8000) || 'Sorry, I could not answer that. Please try again.';
        // save this exchange for this account (best effort: a failed save must not hide the answer)
    try {
      await AgentChat.updateOne(
        { userId: req.userId },
        { $push: { messages: { $each: [{ role: 'user', content: clean[clean.length - 1].content }, { role: 'assistant', content: reply }], $slice: -200 } } },
        { upsert: true }
      );
    } catch (e) { console.error('agent save:', e.message); }
    res.json({ reply });
  } catch (err) {
    console.error('agent:', err.message);
    res.status(502).json({ message: 'The assistant is unavailable right now' });
  }
});

// GET /api/agent/history -> { messages: [{ role, content, createdAt }] }  (last 50 of this user's conversation)
router.get('/history', async (req, res) => {
  try {
    const chat = await AgentChat.findOne({ userId: req.userId }).lean();
    res.json({ messages: cleanMessages(((chat && chat.messages) || []).slice(-50)) });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// DELETE /api/agent/history -> clears this user's conversation
router.delete('/history', async (req, res) => {
  try {
    await AgentChat.deleteOne({ userId: req.userId });
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

module.exports = router;