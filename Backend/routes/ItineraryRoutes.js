const express = require('express');
const auth = require('../middleware/auth');
const User = require('../models/User');
const Itinerary = require('../models/Itinerary');
const Group = require('../models/Group');
const { createSoloTrip, satisfactionFromDays, deleteGroupTrip } = require('../services/tripStore');
const { recomputeDays } = require('../services/itineraryEdit');
const { pickDayPlaces } = require('../services/regenerateDay');
const { optimizeOrder } = require('../services/optimizeDay');
const { getDurationMatrix } = require('../services/osrm');
const { memberNamesOf } = require('../services/memberNames');

// what recomputeDays expects for a place that is already in the trip
const asPayload = (p) => ({
  poiId: p.poiId, name: p.name, kind: p.kind, location: p.location,
  visitMinutes: p.visitMinutes, score: p.score, matched: p.matched, source: p.source,
});
const { loadRegionPois, matchedCategories } = require('../services/candidates');

const router = express.Router();

// middleware/auth.js sets req.userId
const userIdOf = (req) => String(req.userId);

// POST /api/itineraries/solo   body: { regionSlug, startDate: 'YYYY-MM-DD', endDate: 'YYYY-MM-DD' }
// The number of days comes from the dates (both days included).
router.post('/solo', auth, async (req, res) => {
  try {
    const { regionSlug, startDate, endDate } = req.body || {};
    res.status(201).json(await createSoloTrip({ userId: userIdOf(req), regionSlug, startDate, endDate }));
  } catch (err) {
    res.status(err.status || 500).json({ message: err.message });
  }
});

// GET /api/itineraries  (my itineraries, newest first)
router.get('/', auth, async (req, res) => {
  try {
    const me = userIdOf(req);
    const groups = await Group.find({ members: { $elemMatch: { userId: me, status: 'accepted' } } }).select('_id name').lean();
    const groupName = new Map(groups.map((g) => [String(g._id), g.name]));
    const list = await Itinerary.find({ $or: [{ ownerId: me }, { groupId: { $in: groups.map((g) => g._id) } }] })
      .sort({ createdAt: -1 })
      .select('-__v')
      .lean();
    res.json(list.map((it) => ({
      ...it,
      isOwner: String(it.ownerId) === me,
      groupName: it.groupId ? groupName.get(String(it.groupId)) || null : null,
    })));
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.delete('/:id', auth, async (req, res) => {
  try {
    const it = await Itinerary.findById(req.params.id);
    if (!it) return res.status(404).json({ message: 'Not found' });
    if (String(it.ownerId) !== userIdOf(req)) {
      return res.status(403).json({ message: 'This itinerary does not belong to you.' });
    }
    if (it.groupId) {
      const g = await Group.findById(it.groupId);
      if (g) {
        await deleteGroupTrip(g, it);
        return res.json({ ok: true });
      }
    }
    await it.deleteOne();
    res.json({ ok: true });
  } catch (err) {
    res.status(err.name === 'CastError' ? 400 : 500).json({ message: err.name === 'CastError' ? 'Invalid id' : err.message });
  }
});
// GET /api/itineraries/:id
router.get('/:id', auth, async (req, res) => {
  try {
    const it = await Itinerary.findById(req.params.id);
    if (!it) return res.status(404).json({ message: 'Not found' });
    if (String(it.ownerId) !== userIdOf(req)) {
      return res.status(403).json({ message: 'This itinerary does not belong to you.' });
    }
        // group trips also carry { userId: name } so the fairness card shows real names
    const memberNames = it.type === 'group' ? await memberNamesOf(it) : {};
    res.json({ ...it.toObject(), memberNames });
  } catch (err) {
    res.status(400).json({ message: 'Invalid id' });
  }
});

// PUT /api/itineraries/:id/days   body: { days: [{ day, places: [...] }] }
// Day adjustment: add / remove / reorder / move between days. Travel times are recomputed (OSRM, else estimate).
// Sending the current days unchanged is also the way to ask for the road times again.
router.put('/:id/days', auth, async (req, res) => {
  try {
    const it = await Itinerary.findById(req.params.id);
    if (!it) return res.status(404).json({ message: 'Not found' });
    if (String(it.ownerId) !== userIdOf(req)) {
      return res.status(403).json({ message: 'This itinerary does not belong to you.' });
    }

    const existing = it.days.map((d) => (d.toObject ? d.toObject() : d));
    let result;
    try {
      result = await recomputeDays(existing, (req.body || {}).days);
    } catch (e) {
      return res.status(400).json({ message: e.message });
    }

    it.days = result.days;
    if (result.source) it.travelTimeSource = result.source;
    // group trip: member satisfaction follows the places that are in the plan now
    if (it.type === 'group') {
      const ids = (it.participants || []).map((p) => p.userId).filter(Boolean);
      it.satisfaction = satisfactionFromDays(result.days, ids.length ? ids : (it.satisfaction || []).map((s) => s.userId));
    }
    // once the road times are there, the old "estimated" warning is no longer true
    if (result.source === 'osrm') {
      it.warnings = (it.warnings || []).filter((w) => !/estimated from straight-line/i.test(w));
    }
    await it.save(); // schema validation errors land in the catch below
    res.json({ itinerary: it, warnings: result.warnings });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.post('/:id/days/:day/regenerate', auth, async (req, res) => {
  try {
    const it = await Itinerary.findById(req.params.id);
    if (!it) return res.status(404).json({ message: 'Not found' });
    if (String(it.ownerId) !== userIdOf(req)) return res.status(403).json({ message: 'This itinerary does not belong to you.' });

    if (it.groupId) {
      return res.status(400).json({ message: 'A single day of a group trip cannot be regenerated. Regenerate the whole trip from the group trips list.' });
    }

    const dayNo = Number(req.params.day);
    const existing = it.days.map((d) => (d.toObject ? d.toObject() : d));
    if (!existing.some((d) => d.day === dayNo)) return res.status(404).json({ message: 'This day was not found.' });

    const regionSlug = it.regionSlug || (req.body || {}).regionSlug; // NOT VERIFIED: does your Itinerary store regionSlug?
    if (!regionSlug) return res.status(400).json({ message: 'regionSlug is required' });
    const user = await User.findById(userIdOf(req)).select('interests pace');
    if (!user || !user.interests || user.interests.length === 0) {
      return res.status(400).json({ message: 'Choose your interests first.' });
    }

    const pois = await loadRegionPois(regionSlug);
    const usedIds = existing.flatMap((d) => d.places).map((p) => p.poiId).filter(Boolean);
    const picked = await pickDayPlaces({ interests: user.interests, pace: user.pace }, pois, usedIds);
    if (picked.places.length === 0) return res.status(409).json({ message: 'No new places were found for this day.' });

    const autoSource = (existing.flatMap((d) => d.places).find((p) => p.source && p.source !== 'manual') || {}).source;
    const asPayload = (p) => ({
      poiId: p.poiId, name: p.name, kind: p.kind, location: p.location,
      visitMinutes: p.visitMinutes, score: p.score, matched: p.matched, source: p.source,
    });
    const payload = existing.map((d) =>
      d.day !== dayNo
        ? { day: d.day, places: d.places.map(asPayload) }
        : {
            day: d.day,
            places: picked.places.map(({ poi, score }) => ({
              poiId: poi._id, name: poi.name, kind: poi.kind,
              location: { lat: poi.location.coordinates[1], lon: poi.location.coordinates[0] },
              visitMinutes: poi.avgVisitDuration, score, matched: matchedCategories(user, poi),
              ...(autoSource ? { source: autoSource } : {}),
            })),
          }
    );

    const result = await recomputeDays(existing, payload);
    it.days = result.days;
    if (result.source) it.travelTimeSource = result.source;
    await it.save();
    res.json({ itinerary: it, warnings: [...(result.warnings || []), ...picked.warnings], regeneratedDay: dayNo });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// POST /api/itineraries/:id/days/:day/optimize
// Re-orders the SAVED places of one day for the least road time (Held-Karp up to 12 places, else NN + 2-opt).
// Editing keeps the user's own order; this is the explicit "best order" step. Works for solo and group trips.
router.post('/:id/days/:day/optimize', auth, async (req, res) => {
  try {
    const it = await Itinerary.findById(req.params.id);
    if (!it) return res.status(404).json({ message: 'Not found' });
    if (String(it.ownerId) !== userIdOf(req)) return res.status(403).json({ message: 'This itinerary is not yours' });

    const dayNo = Number(req.params.day);
    const existing = it.days.map((d) => (d.toObject ? d.toObject() : d));
    const day = existing.find((d) => d.day === dayNo);
    if (!day) return res.status(404).json({ message: 'This day does not exist' });

    const pts = day.places.map((p) => ({ lat: p.location.lat, lon: p.location.lon }));
    const m = pts.length > 1 ? await getDurationMatrix(pts) : { durationsMin: pts.map(() => [0]), source: null };
    const r = optimizeOrder(m.durationsMin);
    const round = (x) => Math.round(x * 10) / 10;
    if (!r.changed) {
      return res.json({ itinerary: it, changed: false, method: r.method, beforeMinutes: round(r.before), afterMinutes: round(r.after), source: m.source });
    }

    const payload = existing.map((d) => ({
      day: d.day,
      places: (d.day === dayNo ? r.order.map((i) => d.places[i]) : d.places).map(asPayload),
    }));
    const result = await recomputeDays(existing, payload);
    it.days = result.days;
    if (result.source) it.travelTimeSource = result.source;
    await it.save();
    res.json({
      itinerary: it, changed: true, method: r.method, source: m.source,
      beforeMinutes: round(r.before), afterMinutes: round(r.after), warnings: result.warnings,
    });
  } catch (err) {
    res.status(err.name === 'CastError' ? 400 : 500).json({ message: err.name === 'CastError' ? 'Invalid id' : err.message });
  }
});

module.exports = router;
