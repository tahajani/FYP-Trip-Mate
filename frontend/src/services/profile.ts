// User profile API (backend: routes/userRoutes.js GET /api/users/:id/profile, id = user id or "me").
import api from './api';

export type ProfileTrip = {
  id: string; type: 'solo' | 'group'; groupId: string | null; groupName: string | null;
  regionSlug: string | null; startDate: string | null; endDate: string | null; dayCount: number; placeCount: number; createdAt: string;
};
export type ProfileGroup = { id: string; name: string; isOwner: boolean; members: number; regionSlug: string | null };

export type Profile = {
  id: string; name: string; interests: string[]; pace: string; memberSince: string; isMe: boolean;
  stats: { soloTrips: number; groupTrips: number; groups: number; citiesVisited: number };
  email?: string; trips?: ProfileTrip[]; groups?: ProfileGroup[]; // only on my own profile
  match?: { score: number; sharedInterests: string[]; isCompanion: boolean } | null; // only on someone else's
  sharedGroups?: number;
};

export async function fetchProfile(id: string): Promise<Profile> {
  const { data } = await api.get(`/users/${encodeURIComponent(id)}/profile`);
  return data;
}
