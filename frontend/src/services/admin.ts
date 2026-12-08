// Admin panel API (backend: routes/adminRoutes.js, /api/admin/*). Only users with role 'admin' get answers.
import api from './api';

export type AdminStats = {
  users: number; suspended: number; newUsers: number; groups: number; soloTrips: number; groupTrips: number;
  messages: number; flaggedPending: number; pois: number; poisToReview: number;
};
export type AdminUser = {
  id: string; name: string; email: string; role: 'user' | 'admin'; suspended: boolean; suspendedReason: string;
  interests: string[]; pace: string; provider: 'email' | 'google' | 'facebook'; createdAt: string;
};
export type AdminGroup = {
  id: string; name: string; city: string | null; owner: { id: string; name: string; email: string } | null;
  members: number; pending: number; trips: number; flaggedMessages: number; createdAt: string;
};
export type FlaggedMessage = {
  id: string; text: string; createdAt: string; label: string | null; score: number | null; source: string | null;
  decision: 'pending' | 'kept' | 'removed'; reviewedAt: string | null;
  sender: { id: string; name: string; email: string } | null; group: { id: string; name: string } | null;
};
export type AdminPoi = {
  id: string; name: string; kind: string | null; city: string | null; avgVisitDuration: number | null;
  intensity: number | null; needsReview: boolean; reviewReason: string; lat: number | null; lon: number | null;
};
export type Page<K extends string, T> = { total: number; page: number; limit: number } & Record<K, T[]>;

export const getStats = async (): Promise<AdminStats> => (await api.get('/admin/stats')).data;

export const getUsers = async (q: string, page = 1): Promise<Page<'users', AdminUser>> =>
  (await api.get('/admin/users', { params: { q, page } })).data;
export const updateUser = async (id: string, body: { suspended?: boolean; reason?: string; role?: 'user' | 'admin' }) =>
  (await api.patch(`/admin/users/${id}`, body)).data;

export const getGroups = async (q: string, page = 1): Promise<Page<'groups', AdminGroup>> =>
  (await api.get('/admin/groups', { params: { q, page } })).data;
export const deleteGroup = async (id: string) => (await api.delete(`/admin/groups/${id}`)).data;

export const getFlagged = async (status: 'pending' | 'reviewed', page = 1): Promise<Page<'messages', FlaggedMessage>> =>
  (await api.get('/admin/moderation', { params: { status, page } })).data;
export const reviewFlagged = async (id: string, action: 'keep' | 'remove', mute?: '1h' | '24h' | '7d') =>
  (await api.post(`/admin/moderation/${id}`, { action, ...(mute ? { mute } : {}) })).data;

export const getPois = async (params: { q?: string; city?: string; review?: boolean; page?: number }):
  Promise<Page<'pois', AdminPoi> & { cities: { slug: string; name: string }[] }> =>
  (await api.get('/admin/pois', { params: { ...params, review: params.review ? '1' : undefined } })).data;
export const updatePoi = async (id: string, body: { name?: string; avgVisitDuration?: number; intensity?: number; needsReview?: boolean }) =>
  (await api.patch(`/admin/pois/${id}`, body)).data;
