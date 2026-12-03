// services/tripStore.js
// Creating, regenerating and listing saved trips. Shared by the itinerary routes, the group routes and the AI agent,
// so a trip made from the app and a trip made by the assistant go through exactly the same code.
const { HttpError } = require('./groupService');
const { generateSoloItinerary, MAX_DAYS } = require('./soloItinerary');
const { generateGroupItinerary } = require('./groupItinerary');
const { loadRegionPois } = require('./candidates');
const { fairnessPollFor } = require('./poll');
const { validateTripDates } = require('../utils/dates');

// Models are required lazily so the pure functions below can be tested without MongoDB.
const model = (name) => require(`../models/${name}`);
const r3 = (x) => Math.round(x * 1000) / 1000;

// ---------- pure helpers ----------

// Member satisfaction from the places that are in the trip now (after edits).
// Places added by hand have no member scores and are not counted.
function satisfactionFromDays(days, memberIds) {
  const places = (days || []).flatMap((d) => d.places || []);
  return memberIds.map((id) => {
    const scores = places
      .map((p) => (p.memberScores || []).find((m) => String(m.userId) === String(id)))
      .filter(Boolean)
      .map((m) => m.score);
    const cumSat = scores.reduce((s, x) => s + x, 0);
    return { userId: id, cumSat: r3(cumSat), avgScore: scores.length ? r3(cumSat / scores.length) : 0 };
  });
}

// What the trip list shows for one saved trip.
function tripSummary(it, latestId = null) {
  const places = (it.days || []).flatMap((d) => d.places || []);
  const sat = it.satisfaction || [];
  return {
    id: String(it._id),
    type: it.type,
    groupId: it.groupId ? String(it.groupId) : null,
    regionSlug: it.regionSlug || null,
    startDate: it.startDate || null,
    endDate: it.endDate || null,
    dayCount: it.dayCount,
    placeCount: places.length,
    consensusCount: places.filter((p) => p.source === 'consensus').length,
    lowestMemberScore: sat.length ? Math.min(...sat.map((s) => s.avgScore)) : null,
    isLatest: latestId ? String(latestId) === String(it._id) : false,
    createdAt: it.createdAt,
    updatedAt: it.updatedAt,
  };
}

// The dates a regenerated trip keeps: its own; a trip without dates, or one whose start is already past,
// keeps its length and starts today (new trips cannot start in the past).
function datesOf(it, today = new Date().toISOString().slice(0, 10)) {
  if (it.startDate && it.endDate && it.startDate >= today) return { startDate: it.startDate, endDate: it.endDate };
  const end = new Date(Date.parse(`${today}T00:00:00Z`) + (Math.max(1, it.dayCount) - 1) * 86400000);
  return { startDate: today, endDate: end.toISOString().slice(0, 10) };
}

// ---------- solo trips ----------

// Creates and saves a solo trip for the user. Throws HttpError(400/404) for bad input.
async function createSoloTrip({ userId, regionSlug, startDate, endDate }) {
  if (!regionSlug || typeof regionSlug !== 'string') throw new HttpError(400, 'regionSlug is required');
  let days;
  try {
    days = validateTripDates(startDate, endDate, { maxDays: MAX_DAYS });
  } catch (e) {
    throw new HttpError(400, e.message);
  }
  const user = await model('User').findById(userId).select('interests pace');
  if (!user) throw new HttpError(404, 'User not found');
  if (!user.interests || user.interests.length === 0) throw new HttpError(400, 'Choose your interests first (onboarding).');

  const Region = model('Region');
  const region = await Region.findOne({ slug: regionSlug }).select('seeded').lean();
  if (!region) throw new HttpError(404, `Unknown region: ${regionSlug}`);
  if (!region.seeded) throw new HttpError(409, `The places of ${regionSlug} are not loaded yet`);

  const result = await generateSoloItinerary({
    user: { interests: user.interests, pace: user.pace },
    days,
    pois: await loadRegionPois(regionSlug),
    regionSlug,
    userId: String(userId),
    startDate,
  });
  const { dropped, moved, poolSize, avgVisitUsed, coverage, ...toSave } = result;
  const saved = await model('Itinerary').create({ ...toSave, ownerId: userId });
  return { itinerary: saved, dropped, moved, poolSize, coverage };
}

// ---------- group trips ----------

// Builds (does not save) a group trip from the group's ACCEPTED members.
async function buildGroupTrip(group, { startDate, endDate, regionSlug }) {
  let days;
  try {
    days = validateTripDates(startDate, endDate, { maxDays: 14 });
  } catch (e) {
    throw new HttpError(400, e.message);
  }
  const slug = regionSlug || group.regionSlug;
  if (!slug || typeof slug !== 'string') throw new HttpError(400, 'regionSlug is required');

  const ids = group.members.filter((m) => m.status === 'accepted').map((m) => m.userId);
  if (ids.length < 2) throw new HttpError(400, 'At least 2 accepted members are needed for a group itinerary');
  const users = await model('User').find({ _id: { $in: ids } }).select('name interests pace');
  const members = users.map((u) => ({ id: String(u._id), name: u.name, interests: u.interests || [], pace: u.pace }));

  try {
    const result = await generateGroupItinerary({
      members, days, pois: await loadRegionPois(slug), regionSlug: slug,
      ownerId: group.ownerId, groupId: group._id, startDate,
    });
    const { dropped, moved, poolSize, avgVisitUsed, selectedCount, consensusCount, pace, ...toSave } = result;
    return { toSave, days, regionSlug: slug, extras: { satisfaction: result.satisfaction, consensusCount, dropped, moved } };
  } catch (e) {
    if (/member|days|interests|pace|date/i.test(e.message)) throw new HttpError(400, e.message);
    throw e;
  }
}

// Closes the group's open fairness polls and opens a new one when the plan is unfair. Never throws.
async function refreshFairnessPoll(group, itinerary) {
  try {
    const GroupPoll = model('GroupPoll');
    await GroupPoll.updateMany({ groupId: group._id, type: 'fairness', status: 'open' }, { status: 'closed', closedAt: new Date() });
    const spec = fairnessPollFor(itinerary.satisfaction);
    if (!spec) return null;
    return (await GroupPoll.create({ groupId: group._id, itineraryId: itinerary._id, createdBy: null, ...spec }))._id;
  } catch (e) {
    console.error('fairness poll:', e.message); // a poll problem must never break itinerary generation
    return null;
  }
}

// New group trip: saved as a NEW entry in the group's trip list and made the latest one.
async function createGroupTrip(group, input) {
  const built = await buildGroupTrip(group, input);
  const saved = await model('Itinerary').create(built.toSave);
  group.latestItineraryId = saved._id;
  group.regionSlug = built.regionSlug;
  group.days = built.days;
  await group.save();
  const pollId = await refreshFairnessPoll(group, saved);
  return { itinerary: saved, ...built.extras, pollId };
}

// Regenerate an existing group trip IN PLACE: same entry in the list, same dates and region, current members.
async function regenerateGroupTrip(group, itinerary) {
  const built = await buildGroupTrip(group, { ...datesOf(itinerary), regionSlug: itinerary.regionSlug });
  const fields = ['days', 'participants', 'satisfaction', 'warnings', 'travelTimeSource', 'startDate', 'endDate', 'dayCount', 'regionId', 'regionSlug'];
  fields.forEach((f) => { if (built.toSave[f] !== undefined) itinerary[f] = built.toSave[f]; });
  await itinerary.save();
  const pollId = String(group.latestItineraryId) === String(itinerary._id) ? await refreshFairnessPoll(group, itinerary) : null;
  return { itinerary, ...built.extras, pollId };
}

// After a group trip is deleted: the newest remaining trip becomes the latest (or none).
async function refreshLatest(group) {
  const newest = await model('Itinerary').findOne({ groupId: group._id }).sort({ createdAt: -1 }).select('_id').lean();
  group.latestItineraryId = newest ? newest._id : null;
  await group.save();
  return group.latestItineraryId;
}

async function deleteGroupTrip(group, itinerary) {
  await itinerary.deleteOne();
  try {
    await model('GroupPoll').updateMany({ itineraryId: itinerary._id, status: 'open' }, { status: 'closed', closedAt: new Date() });
  } catch (e) {
    console.error('close polls:', e.message);
  }
  return refreshLatest(group);
}

module.exports = {
  satisfactionFromDays, tripSummary, datesOf,
  createSoloTrip, buildGroupTrip, createGroupTrip, regenerateGroupTrip, deleteGroupTrip, refreshLatest, refreshFairnessPoll,
};
