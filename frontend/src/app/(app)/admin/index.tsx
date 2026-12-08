// Admin panel: overview numbers, users, groups, flagged chat messages and place review.
// The backend checks the admin role on every call; this screen only hides itself from other users.
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Redirect, useRouter } from 'expo-router';
import { useAuth } from '../../../context/AuthContext';
import { colors, shadow } from '../../../components/auth-styles';
import { confirmAction, errMsg } from '../../../components/ui';
import {
  AdminGroup, AdminPoi, AdminStats, AdminUser, FlaggedMessage,
  deleteGroup, getFlagged, getGroups, getPois, getStats, getUsers, reviewFlagged, updatePoi, updateUser,
} from '../../../services/admin';

type Tab = 'overview' | 'moderation' | 'users' | 'groups' | 'places';
const TABS: { key: Tab; label: string; icon: string }[] = [
  { key: 'overview', label: 'Overview', icon: '📊' },
  { key: 'moderation', label: 'Moderation', icon: '⚑' },
  { key: 'users', label: 'Users', icon: '👤' },
  { key: 'groups', label: 'Groups', icon: '👥' },
  { key: 'places', label: 'Places', icon: '📍' },
];

const date = (iso?: string | null) => (iso ? new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '');

export default function AdminPanel() {
  const { user } = useAuth();
  const router = useRouter();
  const [tab, setTab] = useState<Tab>('overview');

  if (user?.role !== 'admin') return <Redirect href="/" />;

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScrollView contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
        <View style={s.header}>
          <Pressable onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} hitSlop={8}>
            <Text style={s.back}>← Back</Text>
          </Pressable>
          <Text style={s.title}>Admin panel</Text>
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.tabs}>
          {TABS.map((t) => (
            <Pressable key={t.key} style={[s.tab, tab === t.key && s.tabOn]} onPress={() => setTab(t.key)}>
              <Text style={[s.tabText, tab === t.key && s.tabTextOn]}>{t.icon} {t.label}</Text>
            </Pressable>
          ))}
        </ScrollView>

        {tab === 'overview' && <Overview onOpen={setTab} />}
        {tab === 'moderation' && <Moderation />}
        {tab === 'users' && <Users myId={user.id} />}
        {tab === 'groups' && <Groups />}
        {tab === 'places' && <Places />}
      </ScrollView>
    </View>
  );
}

// ---------------------------------------------------------------- shared bits
function useLoader<T>(load: () => Promise<T>, deps: unknown[]) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const reload = useCallback(async () => {
    setLoading(true);
    setError('');
    try { setData(await load()); } catch (e) { setError(errMsg(e)); } finally { setLoading(false); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  useEffect(() => { reload(); }, [reload]);
  return { data, setData, error, setError, loading, reload };
}

function Search({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  return <TextInput style={s.search} value={value} onChangeText={onChange} placeholder={placeholder} placeholderTextColor="#94a3b8" />;
}

function Pager({ page, total, limit, onPage }: { page: number; total: number; limit: number; onPage: (p: number) => void }) {
  const pages = Math.max(1, Math.ceil(total / limit));
  if (pages <= 1) return null;
  return (
    <View style={s.pager}>
      <Pressable disabled={page <= 1} onPress={() => onPage(page - 1)} style={[s.small, page <= 1 && s.disabled]}><Text style={s.smallText}>‹ Prev</Text></Pressable>
      <Text style={s.muted}>Page {page} of {pages}</Text>
      <Pressable disabled={page >= pages} onPress={() => onPage(page + 1)} style={[s.small, page >= pages && s.disabled]}><Text style={s.smallText}>Next ›</Text></Pressable>
    </View>
  );
}

function Status({ loading, error, empty }: { loading: boolean; error: string; empty?: string | false }) {
  if (loading) return <ActivityIndicator style={{ marginVertical: 24 }} color={colors.primary} />;
  if (error) return <Text style={s.error}>{error}</Text>;
  if (empty) return <Text style={[s.muted, { textAlign: 'center', marginVertical: 24 }]}>{empty}</Text>;
  return null;
}

// debounce a search box so each key press does not call the API
function useDebounced(value: string, ms = 350) {
  const [v, setV] = useState(value);
  useEffect(() => { const t = setTimeout(() => setV(value), ms); return () => clearTimeout(t); }, [value, ms]);
  return v;
}

// ---------------------------------------------------------------- overview
function Overview({ onOpen }: { onOpen: (t: Tab) => void }) {
  const { data, error, loading } = useLoader<AdminStats>(getStats, []);
  if (!data) return <Status loading={loading} error={error} />;
  const tiles: { label: string; value: number; sub?: string; tab?: Tab; alert?: boolean }[] = [
    { label: 'Flagged messages', value: data.flaggedPending, sub: 'waiting for review', tab: 'moderation', alert: data.flaggedPending > 0 },
    { label: 'Places to review', value: data.poisToReview, sub: `of ${data.pois} places`, tab: 'places', alert: data.poisToReview > 0 },
    { label: 'Users', value: data.users, sub: `${data.newUsers} new this week`, tab: 'users' },
    { label: 'Suspended', value: data.suspended, tab: 'users' },
    { label: 'Groups', value: data.groups, tab: 'groups' },
    { label: 'Trips', value: data.soloTrips + data.groupTrips, sub: `${data.soloTrips} solo · ${data.groupTrips} group` },
    { label: 'Chat messages', value: data.messages },
  ];
  return (
    <View style={s.grid}>
      {tiles.map((t) => (
        <Pressable key={t.label} style={[s.tile, t.alert && s.tileAlert]} disabled={!t.tab} onPress={() => t.tab && onOpen(t.tab)}>
          <Text style={[s.tileValue, t.alert && { color: colors.accent }]}>{t.value}</Text>
          <Text style={s.tileLabel}>{t.label}</Text>
          {t.sub && <Text style={s.tileSub}>{t.sub}</Text>}
        </Pressable>
      ))}
    </View>
  );
}

// ---------------------------------------------------------------- moderation
const LABEL: Record<string, string> = { abuse: 'Abusive', insult: 'Insult', sexual: 'Sexual', threat: 'Threat' };

function Moderation() {
  const [status, setStatus] = useState<'pending' | 'reviewed'>('pending');
  const [page, setPage] = useState(1);
  const [busy, setBusy] = useState<string | null>(null);
  const { data, setData, error, setError, loading } = useLoader(() => getFlagged(status, page), [status, page]);

  const act = async (m: FlaggedMessage, action: 'keep' | 'remove', mute?: '24h') => {
    setBusy(m.id);
    try {
      await reviewFlagged(m.id, action, mute);
      setData((d) => (d ? { ...d, total: d.total - 1, messages: d.messages.filter((x) => x.id !== m.id) } : d));
    } catch (e) { setError(errMsg(e)); } finally { setBusy(null); }
  };

  return (
    <View>
      <View style={s.segment}>
        {(['pending', 'reviewed'] as const).map((k) => (
          <Pressable key={k} style={[s.segBtn, status === k && s.segOn]} onPress={() => { setStatus(k); setPage(1); }}>
            <Text style={[s.segText, status === k && s.segTextOn]}>{k === 'pending' ? 'To review' : 'Reviewed'}</Text>
          </Pressable>
        ))}
      </View>
      <Status loading={loading} error={error} empty={!loading && data?.messages.length === 0 && (status === 'pending' ? 'Nothing to review. 🎉' : 'No reviewed messages yet.')} />
      {!loading && data?.messages.map((m) => (
        <View key={m.id} style={s.card}>
          <View style={s.rowBetween}>
            <Text style={s.cardTitle}>{m.sender?.name ?? 'Unknown'} <Text style={s.muted}>in {m.group?.name ?? 'deleted group'}</Text></Text>
            <Text style={[s.pill, s.pillWarn]}>{LABEL[m.label ?? ''] ?? 'Flagged'}{m.score != null ? ` · ${Math.round(m.score * 100)}%` : ''}</Text>
          </View>
          <Text style={s.quote}>“{m.text}”</Text>
          <Text style={s.tileSub}>{date(m.createdAt)}{m.source ? ` · detected by ${m.source === 'ml' ? 'the classifier' : 'the rules'}` : ''}</Text>
          {status === 'pending' ? (
            <View style={s.actionsRow}>
              <Pressable style={[s.small, s.smallOk]} disabled={busy === m.id} onPress={() => act(m, 'keep')}><Text style={[s.smallText, { color: '#15803d' }]}>Keep</Text></Pressable>
              <Pressable style={[s.small, s.smallDanger]} disabled={busy === m.id} onPress={() => act(m, 'remove')}><Text style={[s.smallText, { color: '#b91c1c' }]}>Remove</Text></Pressable>
              <Pressable style={[s.small, s.smallDanger]} disabled={busy === m.id} onPress={() => act(m, 'remove', '24h')}><Text style={[s.smallText, { color: '#b91c1c' }]}>Remove + mute 24h</Text></Pressable>
              {busy === m.id && <ActivityIndicator color={colors.primary} />}
            </View>
          ) : (
            <Text style={[s.pill, m.decision === 'removed' ? s.pillDanger : s.pillOk, { alignSelf: 'flex-start', marginTop: 8 }]}>
              {m.decision === 'removed' ? 'Removed' : 'Kept'} · {date(m.reviewedAt)}
            </Text>
          )}
        </View>
      ))}
      {data && <Pager page={page} total={data.total} limit={data.limit} onPage={setPage} />}
    </View>
  );
}

// ---------------------------------------------------------------- users
function Users({ myId }: { myId: string }) {
  const [q, setQ] = useState('');
  const query = useDebounced(q);
  const [page, setPage] = useState(1);
  const { data, setData, error, setError, loading } = useLoader(() => getUsers(query, page), [query, page]);

  const change = (u: AdminUser, body: Parameters<typeof updateUser>[1], title: string, message: string) =>
    confirmAction(title, message, async () => {
      try {
        await updateUser(u.id, body);
        setData((d) => d ? { ...d, users: d.users.map((x) => (x.id === u.id ? { ...x, ...body, suspended: body.suspended ?? x.suspended, role: body.role ?? x.role } : x)) } : d);
      } catch (e) { setError(errMsg(e)); }
    });

  return (
    <View>
      <Search value={q} onChange={(v) => { setQ(v); setPage(1); }} placeholder="Search by name or email" />
      <Status loading={loading} error={error} empty={!loading && data?.users.length === 0 && 'No users found.'} />
      {!loading && data?.users.map((u) => (
        <View key={u.id} style={[s.card, u.suspended && { opacity: 0.75 }]}>
          <View style={s.rowBetween}>
            <View style={{ flex: 1 }}>
              <Text style={s.cardTitle}>{u.name}{u.id === myId ? ' (you)' : ''}</Text>
              <Text style={s.muted}>{u.email}</Text>
            </View>
            <View style={{ alignItems: 'flex-end', gap: 4 }}>
              {u.role === 'admin' && <Text style={[s.pill, s.pillOk]}>Admin</Text>}
              {u.suspended && <Text style={[s.pill, s.pillDanger]}>Suspended</Text>}
            </View>
          </View>
          <Text style={s.tileSub}>Joined {date(u.createdAt)} · {u.provider} · {u.interests.length} interests · {u.pace} pace</Text>
          {u.suspended && !!u.suspendedReason && <Text style={s.tileSub}>Reason: {u.suspendedReason}</Text>}
          {u.id !== myId && (
            <View style={s.actionsRow}>
              {u.suspended ? (
                <Pressable style={[s.small, s.smallOk]} onPress={() => change(u, { suspended: false }, 'Restore account', `Let ${u.name} log in again?`)}>
                  <Text style={[s.smallText, { color: '#15803d' }]}>Restore</Text>
                </Pressable>
              ) : (
                <Pressable style={[s.small, s.smallDanger]} onPress={() => change(u, { suspended: true, reason: 'Suspended by an admin' }, 'Suspend account', `${u.name} will not be able to log in or chat.`)}>
                  <Text style={[s.smallText, { color: '#b91c1c' }]}>Suspend</Text>
                </Pressable>
              )}
              <Pressable style={s.small} onPress={() => change(u, { role: u.role === 'admin' ? 'user' : 'admin' }, 'Change role', u.role === 'admin' ? `Remove admin access from ${u.name}?` : `Make ${u.name} an admin?`)}>
                <Text style={s.smallText}>{u.role === 'admin' ? 'Remove admin' : 'Make admin'}</Text>
              </Pressable>
            </View>
          )}
        </View>
      ))}
      {data && <Pager page={page} total={data.total} limit={data.limit} onPage={setPage} />}
    </View>
  );
}

// ---------------------------------------------------------------- groups
function Groups() {
  const [q, setQ] = useState('');
  const query = useDebounced(q);
  const [page, setPage] = useState(1);
  const { data, setData, error, setError, loading } = useLoader(() => getGroups(query, page), [query, page]);

  const remove = (g: AdminGroup) =>
    confirmAction('Delete group', `Delete "${g.name}" with its chat, polls and ${g.trips} trip(s)? This cannot be undone.`, async () => {
      try {
        await deleteGroup(g.id);
        setData((d) => (d ? { ...d, total: d.total - 1, groups: d.groups.filter((x) => x.id !== g.id) } : d));
      } catch (e) { setError(errMsg(e)); }
    });

  return (
    <View>
      <Search value={q} onChange={(v) => { setQ(v); setPage(1); }} placeholder="Search by group name or city" />
      <Status loading={loading} error={error} empty={!loading && data?.groups.length === 0 && 'No groups found.'} />
      {!loading && data?.groups.map((g) => (
        <View key={g.id} style={s.card}>
          <View style={s.rowBetween}>
            <View style={{ flex: 1 }}>
              <Text style={s.cardTitle}>{g.name}</Text>
              <Text style={s.muted}>Owner: {g.owner?.name ?? 'unknown'}{g.city ? ` · ${g.city}` : ''}</Text>
            </View>
            {g.flaggedMessages > 0 && <Text style={[s.pill, s.pillWarn]}>⚑ {g.flaggedMessages}</Text>}
          </View>
          <Text style={s.tileSub}>{g.members} members{g.pending ? ` · ${g.pending} invited` : ''} · {g.trips} trips · created {date(g.createdAt)}</Text>
          <View style={s.actionsRow}>
            <Pressable style={[s.small, s.smallDanger]} onPress={() => remove(g)}><Text style={[s.smallText, { color: '#b91c1c' }]}>Delete group</Text></Pressable>
          </View>
        </View>
      ))}
      {data && <Pager page={page} total={data.total} limit={data.limit} onPage={setPage} />}
    </View>
  );
}

// ---------------------------------------------------------------- places (POI review and enrichment)
function Places() {
  const [q, setQ] = useState('');
  const query = useDebounced(q);
  const [city, setCity] = useState('');
  const [review, setReview] = useState(true);
  const [page, setPage] = useState(1);
  const { data, setData, error, setError, loading } = useLoader(() => getPois({ q: query, city: city || undefined, review, page }), [query, city, review, page]);

  const save = async (p: AdminPoi, body: Parameters<typeof updatePoi>[1]) => {
    try {
      await updatePoi(p.id, body);
      setData((d) => d ? {
        ...d,
        pois: review && body.needsReview === false ? d.pois.filter((x) => x.id !== p.id) : d.pois.map((x) => (x.id === p.id ? { ...x, ...body } : x)),
      } : d);
    } catch (e) { setError(errMsg(e)); }
  };

  return (
    <View>
      <Search value={q} onChange={(v) => { setQ(v); setPage(1); }} placeholder="Search by place name or type" />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingBottom: 10 }}>
        <Pressable style={[s.filter, review && s.filterOn]} onPress={() => { setReview(!review); setPage(1); }}>
          <Text style={[s.filterText, review && s.filterTextOn]}>Needs review</Text>
        </Pressable>
        {[{ slug: '', name: 'All cities' }, ...(data?.cities ?? [])].map((c) => (
          <Pressable key={c.slug || 'all'} style={[s.filter, city === c.slug && s.filterOn]} onPress={() => { setCity(c.slug); setPage(1); }}>
            <Text style={[s.filterText, city === c.slug && s.filterTextOn]}>{c.name}</Text>
          </Pressable>
        ))}
      </ScrollView>
      <Status loading={loading} error={error} empty={!loading && data?.pois.length === 0 && (review ? 'No places need review.' : 'No places found.')} />
      {!loading && data?.pois.map((p) => <PoiRow key={p.id} poi={p} onSave={(body) => save(p, body)} />)}
      {data && <Pager page={page} total={data.total} limit={data.limit} onPage={setPage} />}
    </View>
  );
}

function PoiRow({ poi, onSave }: { poi: AdminPoi; onSave: (b: Parameters<typeof updatePoi>[1]) => Promise<void> }) {
  const [edit, setEdit] = useState(false);
  const [name, setName] = useState(poi.name);
  const [visit, setVisit] = useState(String(poi.avgVisitDuration ?? ''));
  const [busy, setBusy] = useState(false);
  const run = async (b: Parameters<typeof updatePoi>[1]) => { setBusy(true); await onSave(b); setBusy(false); setEdit(false); };

  return (
    <View style={s.card}>
      <View style={s.rowBetween}>
        <View style={{ flex: 1 }}>
          <Text style={s.cardTitle}>{poi.name}</Text>
          <Text style={s.muted}>{[poi.kind, poi.city].filter(Boolean).join(' · ')}</Text>
        </View>
        {poi.needsReview && <Text style={[s.pill, s.pillWarn]}>Review</Text>}
      </View>
      <Text style={s.tileSub}>
        Visit {poi.avgVisitDuration ?? '?'} min · intensity {poi.intensity ?? '?'}{poi.reviewReason ? ` · ${poi.reviewReason}` : ''}
      </Text>
      {edit ? (
        <View style={{ gap: 8, marginTop: 8 }}>
          <TextInput style={s.search} value={name} onChangeText={setName} placeholder="Place name" />
          <TextInput style={s.search} value={visit} onChangeText={setVisit} placeholder="Visit time (minutes)" keyboardType="number-pad" />
          <View style={s.actionsRow}>
            <Pressable style={[s.small, s.smallOk]} disabled={busy} onPress={() => run({ name, avgVisitDuration: Number(visit), needsReview: false })}>
              <Text style={[s.smallText, { color: '#15803d' }]}>Save and approve</Text>
            </Pressable>
            <Pressable style={s.small} onPress={() => setEdit(false)}><Text style={s.smallText}>Cancel</Text></Pressable>
          </View>
        </View>
      ) : (
        <View style={s.actionsRow}>
          {poi.needsReview && (
            <Pressable style={[s.small, s.smallOk]} disabled={busy} onPress={() => run({ needsReview: false })}>
              <Text style={[s.smallText, { color: '#15803d' }]}>Approve</Text>
            </Pressable>
          )}
          <Pressable style={s.small} onPress={() => setEdit(true)}><Text style={s.smallText}>Edit</Text></Pressable>
          {!poi.needsReview && (
            <Pressable style={s.small} disabled={busy} onPress={() => run({ needsReview: true })}><Text style={s.smallText}>Mark for review</Text></Pressable>
          )}
        </View>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  content: { padding: 20, paddingTop: 48, paddingBottom: 60, width: '100%', maxWidth: 900, alignSelf: 'center' },
  header: { gap: 6, marginBottom: 14 },
  back: { color: colors.primary, fontWeight: '700' },
  title: { fontSize: 28, fontWeight: '800', color: colors.text },
  tabs: { gap: 8, paddingBottom: 16 },
  tab: { paddingHorizontal: 14, paddingVertical: 9, borderRadius: 999, backgroundColor: '#fff', borderWidth: 1, borderColor: colors.border },
  tabOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  tabText: { fontWeight: '700', color: colors.text },
  tabTextOn: { color: '#fff' },

  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  tile: { flexGrow: 1, flexBasis: 150, backgroundColor: '#fff', borderRadius: 18, padding: 16, borderWidth: 1, borderColor: colors.border, ...shadow },
  tileAlert: { borderColor: '#fdba74', backgroundColor: colors.accentSoft },
  tileValue: { fontSize: 30, fontWeight: '800', color: colors.text },
  tileLabel: { fontWeight: '700', color: colors.text, marginTop: 2 },
  tileSub: { color: colors.muted, fontSize: 12, marginTop: 4 },

  card: { backgroundColor: '#fff', borderRadius: 16, padding: 14, marginBottom: 10, borderWidth: 1, borderColor: colors.border },
  cardTitle: { fontSize: 15, fontWeight: '800', color: colors.text },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 },
  quote: { fontSize: 15, color: colors.text, marginTop: 8, fontStyle: 'italic' },
  muted: { color: colors.muted, fontWeight: '400' },
  error: { color: '#b91c1c', marginVertical: 10 },

  search: { borderWidth: 1, borderColor: colors.border, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, backgroundColor: '#fff', marginBottom: 10, color: colors.text },
  actionsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10, alignItems: 'center' },
  small: { borderWidth: 1, borderColor: colors.border, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 7, backgroundColor: '#fff' },
  smallOk: { borderColor: '#86efac', backgroundColor: '#f0fdf4' },
  smallDanger: { borderColor: '#fecaca', backgroundColor: '#fef2f2' },
  smallText: { fontWeight: '700', color: colors.text, fontSize: 13 },
  disabled: { opacity: 0.4 },
  pager: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 6 },

  pill: { fontSize: 11, fontWeight: '800', borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3, overflow: 'hidden' },
  pillWarn: { color: '#9a3412', backgroundColor: '#ffedd5' },
  pillDanger: { color: '#991b1b', backgroundColor: '#fee2e2' },
  pillOk: { color: '#115e59', backgroundColor: '#ccfbf1' },

  segment: { flexDirection: 'row', backgroundColor: '#e7e5e4', borderRadius: 12, padding: 3, marginBottom: 12, alignSelf: 'flex-start' },
  segBtn: { paddingHorizontal: 14, paddingVertical: 7, borderRadius: 10 },
  segOn: { backgroundColor: '#fff' },
  segText: { fontWeight: '700', color: colors.muted },
  segTextOn: { color: colors.text },

  filter: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999, borderWidth: 1, borderColor: colors.border, backgroundColor: '#fff' },
  filterOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  filterText: { fontWeight: '700', color: colors.text, fontSize: 13 },
  filterTextOn: { color: '#fff' },
});
