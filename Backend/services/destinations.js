// services/destinations.js
// Pure functions (no database) behind the home page "Popular Destinations" and the destination screen.
// Places come from the seeded OSM POIs of a region; every place is ranked for the logged-in user with the
// same soloScore the itinerary engine uses, so what the user browses matches what a trip would pick.
const { CATEGORIES } = require('../config/categories');
const { cosine, userVectorFromInterests, soloScore } = require('./scoring');
const { isUsable, dedupePois, matchedCategories } = require('./candidates');

const MAX_LIMIT = 50;
const TOP_PICKS = 3;

// Usable, de-duplicated places only (the same pool the itinerary engine sees).
const usablePool = (pois) => dedupePois((pois || []).filter(isUsable));

// Categories a place belongs to (weight > 0), strongest first.
function placeCategories(poi) {
  return CATEGORIES.map((name, i) => ({ name, w: poi.interestVector[i] || 0 }))
    .filter((c) => c.w > 0)
    .sort((a, b) => b.w - a.w)
    .map((c) => c.name);
}

function toItem(user, poi) {
  const interest = cosine(userVectorFromInterests(user.interests), poi.interestVector);
  return {
    id: String(poi._id ?? poi.osmId),
    name: poi.name,
    kind: poi.kind || 'attraction',
    location: { lat: poi.location.coordinates[1], lon: poi.location.coordinates[0] },
    visitMinutes: poi.avgVisitDuration,
    score: Math.round(soloScore(user, poi) * 1000) / 1000,
    matchPct: Math.round(interest * 100), // how well the place fits the user's interests, 0-100
    matched: matchedCategories(user, poi), // the user's interests this place fits
    categories: placeCategories(poi),
  };
}

const byScore = (a, b) => b.score - a.score || a.name.localeCompare(b.name);

// Text match on the name, case-insensitive; several words must all appear (order does not matter).
function nameMatches(name, q) {
  const words = String(q || '').toLowerCase().split(/\s+/).filter(Boolean);
  const n = String(name || '').toLowerCase();
  return words.every((w) => n.includes(w));
}

// Counts per category over the usable pool, plus how many places fit the user's interests.
function summarize(user, pool) {
  const categoryCounts = Object.fromEntries(CATEGORIES.map((c) => [c, 0]));
  let forYou = 0;
  for (const poi of pool) {
    placeCategories(poi).forEach((c) => { categoryCounts[c] += 1; });
    if (matchedCategories(user, poi).length > 0) forYou += 1;
  }
  const topPicks = pool
    .map((poi) => toItem(user, poi))
    .filter((p) => p.matched.length > 0)
    .sort(byScore)
    .slice(0, TOP_PICKS)
    .map((p) => p.name);
  return { usable: pool.length, forYou, categoryCounts, topPicks };
}

// filter: 'for_you' (places that fit at least one of the user's interests), 'all', or one category key.
function rankPlaces(user, pool, { filter = 'for_you', q = '', limit = 20, offset = 0 } = {}) {
  if (filter !== 'for_you' && filter !== 'all' && !CATEGORIES.includes(filter)) {
    throw new Error(`Unknown filter: ${filter}`);
  }
  const lim = Math.min(Math.max(1, Number(limit) || 20), MAX_LIMIT);
  const off = Math.max(0, Number(offset) || 0);
  const catIdx = CATEGORIES.indexOf(filter);

  const items = pool
    .filter((poi) => (catIdx >= 0 ? poi.interestVector[catIdx] > 0 : true))
    .filter((poi) => (q ? nameMatches(poi.name, q) : true))
    .map((poi) => toItem(user, poi))
    .filter((p) => (filter === 'for_you' ? p.matched.length > 0 : true))
    .sort(byScore);

  return { total: items.length, offset: off, limit: lim, items: items.slice(off, off + lim) };
}

module.exports = { usablePool, placeCategories, toItem, nameMatches, summarize, rankPlaces, MAX_LIMIT };
