// Destinations API: seeded OSM places ranked for the logged-in user (backend: routes/placeRoutes.js).
import api from './api';

export type DestinationSummary = {
  slug: string;
  name: string;
  usable: number; // places in the city
  forYou: number; // places that fit at least one of the user's interests
  categoryCounts: Record<string, number>;
  topPicks: string[]; // best 3 place names for the user
};

export type RankedPlace = {
  id: string;
  name: string;
  kind: string;
  location: { lat: number; lon: number };
  visitMinutes: number;
  score: number;
  matchPct: number; // 0-100, how well the place fits the user's interests
  matched: string[]; // the user's interests it fits
  categories: string[]; // every category it belongs to, strongest first
};

// 'for_you' | 'all' | one category key
export type PlaceFilter = string;

export type PlacesPage = {
  region: { slug: string; name: string };
  total: number;
  offset: number;
  limit: number;
  items: RankedPlace[];
  summary?: Omit<DestinationSummary, 'slug' | 'name'>;
};

export async function fetchDestinations(): Promise<DestinationSummary[]> {
  const { data } = await api.get('/places/destinations');
  return data;
}

export async function fetchRegionPlaces(
  slug: string,
  opts: { filter?: PlaceFilter; q?: string; limit?: number; offset?: number; summary?: boolean } = {}
): Promise<PlacesPage> {
  const { filter = 'for_you', q = '', limit = 20, offset = 0, summary = false } = opts;
  const { data } = await api.get(`/places/regions/${encodeURIComponent(slug)}/places`, {
    params: { filter, q: q || undefined, limit, offset, summary: summary ? 1 : undefined },
  });
  return data;
}
