// How places are grouped into days.
//   'kmeans' (default, as in the approved proposal): K-Means on Haversine (straight-line) distance between places.
//   'road': k-medoids on the OSRM road travel-time matrix (an alternative kept for comparison).
// OSRM road times are used in both cases for the day lengths, overflow repair and the visiting order.
// Change it with DAY_CLUSTERING=road in Backend/.env.
const CLUSTERING_OPTIONS = ['kmeans', 'road'];
const DAY_CLUSTERING = CLUSTERING_OPTIONS.includes(process.env.DAY_CLUSTERING) ? process.env.DAY_CLUSTERING : 'kmeans';

module.exports = { DAY_CLUSTERING, CLUSTERING_OPTIONS };