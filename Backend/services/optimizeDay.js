// services/optimizeDay.js  "Best order" for one day after the user has added, removed or moved places.
// The editor keeps the order the user chose; this is the explicit step that re-optimises it:
// Held-Karp (exact) up to 12 places, Nearest Neighbour + 2-opt above that, on the road-time matrix.
const { sequenceDay, pathCost } = require('./sequencing');

// D = n x n minutes (may be asymmetric). Returns the best visiting order for an open path with a free start.
function optimizeOrder(D) {
  const n = D.length;
  const current = [...Array(n).keys()];
  const before = n > 1 ? pathCost(D, current) : 0;
  if (n < 3) return { order: current, before, after: before, method: 'none', changed: false };
  const seq = sequenceDay(D, { start: null });
  const better = seq.cost < before - 1e-6;
  return {
    order: better ? seq.order : current,
    before,
    after: better ? seq.cost : before,
    method: seq.method,
    changed: better,
  };
}

module.exports = { optimizeOrder };
