// { userId: name } for every member that appears in a group trip
// (fairness rows, participants and each place's member scores), so the app can show names, not ids.
const User = require('../models/User');

async function memberNamesOf(it) {
  if (!it) return {};
  const ids = new Set();
  (it.satisfaction || []).forEach((s) => s.userId && ids.add(String(s.userId)));
  (it.participants || []).forEach((p) => ids.add(String(p && p.userId ? p.userId : p)));
  (it.days || []).forEach((d) => (d.places || []).forEach((p) => {
    (p.memberScores || []).forEach((m) => m.userId && ids.add(String(m.userId)));
    if (p.selectedFor) ids.add(String(p.selectedFor));
  }));
  const valid = [...ids].filter((id) => /^[0-9a-f]{24}$/i.test(id));
  if (!valid.length) return {};
  const users = await User.find({ _id: { $in: valid } }).select('name').lean();
  return Object.fromEntries(users.map((u) => [String(u._id), u.name || 'Member']));
}

module.exports = { memberNamesOf };