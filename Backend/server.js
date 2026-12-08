const express = require('express');
const mongoose = require('mongoose');
const dotenv = require('dotenv');
const userRoutes = require('./routes/userRoutes');
const socialAuthRoutes = require('./routes/socialAuthRoutes');
const authRoutes = require('./routes/authRoutes');
const itineraryRoutes = require('./routes/ItineraryRoutes')
const http = require('http');
const { Server } = require('socket.io');
const User = require('./models/User');
const { makeModerate } = require('./services/moderation');
const { mlCheck } = require('./services/mlClient');
const { makeBlockCounter } = require('./services/chatMute');
const countBlock = makeBlockCounter();
const jwt = require('jsonwebtoken');
const Group = require('./models/Group');
const GroupMessage = require('./models/GroupMessage');
const { attachGroupChat } = require('./socket/groupChat');
const cors = require('cors');
dotenv.config();

const app = express();

// Middleware
app.use(express.json());
app.use(cors());

app.use('/api/users', userRoutes);
app.use('/api/auth/social', socialAuthRoutes);
app.use('/api/auth',authRoutes)
app.use('/api/groups', require('./routes/groupRoutes'));
app.use('/api/matches', require('./routes/matchRoutes'));
app.use('/api/agent', require('./routes/agentRoutes'));
app.use('/api/places', require('./routes/placeRoutes'));
app.use('/api/routes', require('./routes/routeRoutes'));
app.use('/api/itineraries', itineraryRoutes)
app.use('/api/admin', require('./routes/adminRoutes'));

const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: process.env.CLIENT_ORIGIN ? process.env.CLIENT_ORIGIN.split(',') : true }, // restrict in production
});

app.set('io', io); // routes post poll and itinerary updates into the group chat (services/chatEvents.js)

attachGroupChat(io, {
  // NOT VERIFIED: copy exactly what your middleware/auth.js does (secret name and the id field in the token)
  verifyToken: async (token) => {
    const p = jwt.verify(token, process.env.JWT_SECRET);
    const id = p.id || p.userId || p._id;
    if (await User.exists({ _id: id, suspended: true })) throw new Error('suspended'); // suspended by an admin
    return id;
  },
  isAcceptedMember: async (groupId, userId) => {
    try {
      return !!(await Group.exists({ _id: groupId, members: { $elemMatch: { userId, status: 'accepted' } } }));
    } catch {
      return false; // invalid ObjectId etc.
    }
  },
  saveMessage: (d) => GroupMessage.create(d),
  moderate: makeModerate({ mlCheck, blockAt: 0.85, flagAt: 0.6, timeoutMs: 800, failOpen: true }),
    getMutedUntil: async (groupId, userId) => {
    try {
      const g = await Group.findOne({ _id: groupId, 'members.userId': userId }, { 'members.$': 1 }).lean();
      return g && g.members[0] ? g.members[0].mutedUntil : null;
    } catch {
      return null;
    }
  },
  recordBlock: async (groupId, userId) => {
    const until = countBlock(String(groupId), String(userId));
    if (until) await Group.updateOne({ _id: groupId, 'members.userId': userId }, { $set: { 'members.$.mutedUntil': until } });
    return until;
  },
});

app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    db: mongoose.connection.readyState === 1 ? 'connected' : 'disconnected',
    uptime: Math.round(process.uptime()),
  });
});

const PORT = process.env.PORT 
mongoose.connect(process.env.MONGO_URI)
  .then(() => {
    console.log('MongoDB Connected successfully');
    // app.listen(PORT, () => console.log(`Server running on port http://LOCALHOST:${PORT}`));
  })
  .catch((err) => {
    console.log('Database connection error:', err);
  });

server.listen(PORT, '0.0.0.0', () => console.log(`Server on port ${PORT}`));