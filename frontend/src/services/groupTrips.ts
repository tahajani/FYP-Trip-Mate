// Group trip list API (backend: routes/groupRoutes.js, /api/groups/:id/itineraries).
import api from './api';

export type GroupTripSummary = {
  id: string;
  type: 'group' | 'solo';
  groupId: string | null;
  regionSlug: string | null;
  startDate: string | null;
  endDate: string | null;
  dayCount: number;
  placeCount: number;
  consensusCount: number;
  lowestMemberScore: number | null; // 0-1, how well the plan fits the least happy member
  isLatest: boolean;
  createdAt: string;
  updatedAt: string;
};

export type GroupTripList = { isOwner: boolean; latestId: string | null; trips: GroupTripSummary[] };

export async function fetchGroupTrips(groupId: string): Promise<GroupTripList> {
  const { data } = await api.get(`/groups/${groupId}/itineraries`);
  return data;
}

export async function fetchGroupTrip(groupId: string, itineraryId: string) {
  const { data } = await api.get(`/groups/${groupId}/itineraries/${itineraryId}`);
    return data as { itinerary: any; isOwner: boolean; isLatest: boolean; memberNames?: Record<string, string> };
}

export async function regenerateGroupTrip(groupId: string, itineraryId: string) {
  const { data } = await api.post(`/groups/${groupId}/itineraries/${itineraryId}/regenerate`);
  return data;
}

export async function deleteGroupTrip(groupId: string, itineraryId: string) {
  const { data } = await api.delete(`/groups/${groupId}/itineraries/${itineraryId}`);
  return data as { ok: boolean; latestId: string | null };
}

// path of one group trip on screen
export const groupTripPath = (groupId: string, itineraryId: string) =>
  `/group-itinerary/${groupId}?itineraryId=${itineraryId}`;

export const regionName = (slug?: string | null) => (slug ? slug.charAt(0).toUpperCase() + slug.slice(1) : 'Trip');
