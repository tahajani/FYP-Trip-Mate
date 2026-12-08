const jwt = require('jsonwebtoken');
const User = require('../models/User');

// Checks the JWT, then refuses accounts that an admin has suspended.
module.exports = async (req, res, next) => {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    return res.status(401).json({ message: 'Token missing' });
  }
  let decoded;
  try {
    decoded = jwt.verify(header.split(' ')[1], process.env.JWT_SECRET);
  } catch {
    return res.status(401).json({ message: 'Invalid or expired token' });
  }
  req.userId = decoded.id; // the routes read the user id from here
  try {
    if (await User.exists({ _id: decoded.id, suspended: true })) {
      return res.status(403).json({ message: 'Your account is suspended.', code: 'suspended' });
    }
  } catch {
    // a malformed id or a database hiccup: let the route answer as it normally would
  }
  next();
};
