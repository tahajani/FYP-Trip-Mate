// Gives an existing account the admin role:   node scripts/makeAdmin.js someone@example.com
// Use --remove to take it away again.
require('dotenv').config();
const mongoose = require('mongoose');
const User = require('../models/User');

(async () => {
  const email = String(process.argv[2] || '').trim().toLowerCase();
  const remove = process.argv.includes('--remove');
  if (!email) {
    console.log('Usage: node scripts/makeAdmin.js <email> [--remove]');
    process.exit(1);
  }
  await mongoose.connect(process.env.MONGO_URI);
  const user = await User.findOneAndUpdate({ email }, { role: remove ? 'user' : 'admin' }, { new: true });
  console.log(user ? `${user.email} is now ${user.role}.` : `No user with email ${email}.`);
  await mongoose.disconnect();
})().catch((e) => { console.error(e.message); process.exit(1); });
