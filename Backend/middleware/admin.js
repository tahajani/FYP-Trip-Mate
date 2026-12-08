// Use after middleware/auth.js: lets the request through only for users with role 'admin'.
const User = require('../models/User');

module.exports = async (req, res, next) => {
  try {
    const u = await User.findById(req.userId).select('role suspended').lean();
    if (!u || u.suspended || u.role !== 'admin') return res.status(403).json({ message: 'Admins only.' });
    next();
  } catch {
    res.status(500).json({ message: 'Something went wrong on the server.' });
  }
};
