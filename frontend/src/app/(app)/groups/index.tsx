// Groups: two tabs and one search box.
//  My groups -> groups I am in + invitations (search filters this list instantly)
//  Discover  -> groups I am not in. Empty search: groups that share my interests. Typing: search by name.
//               From here I send a join request; the group owner approves it.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Image, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import api from '../../../services/api';
import { errMsg } from '../../../components/ui';
import { categoryLabel } from '../../../utils/labels';
import { cityImage } from '../../../constants/destinations';

type GroupRow = {
  id: string; name: string; myStatus: string; isOwner: boolean; acceptedCount: number; pendingCount: number;
  maxMembers: number; regionSlug?: string; hasItinerary?: boolean; requestCount?: number;
};
type FoundGroup = {
  id: string; name: string; regionSlug: string | null; memberCount: number; maxMembers: number; full: boolean;
  ownerName: string | null; memberNames: string[]; sharedInterests: string[]; matchPct: number; requested: boolean;
};
type Tab = 'mine' | 'discover';

const TEAL = '#0f766e';
const city = (slug?: string | null) => (slug ? slug.charAt(0).toUpperCase() + slug.slice(1) : null);

export default function GroupsScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ tab?: string }>();
  const [tab, setTab] = useState<Tab>(params.tab === 'discover' ? 'discover' : 'mine');
  const [q, setQ] = useState('');
  const [groups, setGroups] = useState<GroupRow[]>([]);
  const [found, setFound] = useState<FoundGroup[]>([]);
  const [loading, setLoading] = useState(true);
  const [searching, setSearching] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
    const [refreshing, setRefreshing] = useState(false);
  const [discoverKey, setDiscoverKey] = useState(0);

  const loadMine = useCallback(async () => {
    try {
      const { data } = await api.get('/groups');
      setGroups(data);
    } catch (e) {
      setError(errMsg(e, 'Could not load your groups'));
    } finally {
      setLoading(false);
    }
  }, []);
  useFocusEffect(useCallback(() => { loadMine(); }, [loadMine]));
    // pull down to refresh: my groups and invitations, and the Discover list (asked again by the effect below)
  const onRefresh = async () => {
    setRefreshing(true);
    setError(null);
    setDiscoverKey((k) => k + 1);
    await loadMine();
    setRefreshing(false);
  };

  // Discover: asks the server 300 ms after the user stops typing
  useEffect(() => {
    if (tab !== 'discover') return;
    let alive = true;
    setSearching(true);
    const t = setTimeout(async () => {
      try {
        const { data } = await api.get('/groups/discover', { params: q.trim() ? { q: q.trim() } : {} });
        if (alive) setFound(data);
      } catch (e) {
        if (alive) setError(errMsg(e, 'Could not search groups'));
      } finally {
        if (alive) setSearching(false);
      }
    }, 300);
    return () => { alive = false; clearTimeout(t); };
    }, [q, tab, discoverKey]);

  // My groups: filtered on the phone, instantly
  const mine = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return needle ? groups.filter((g) => g.name.toLowerCase().includes(needle)) : groups;
  }, [groups, q]);
  const invites = mine.filter((g) => g.myStatus === 'pending');
  const joined = mine.filter((g) => g.myStatus !== 'pending');

  const run = async (id: string, fn: () => Promise<any>) => {
    setBusyId(id);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setBusyId(null);
    }
  };

  const accept = (g: GroupRow) => run(g.id, async () => {
    await api.post(`/groups/${g.id}/accept`);
    router.push(`/group-chat/${g.id}` as any);
  });
  const decline = (g: GroupRow) => run(g.id, async () => {
    await api.post(`/groups/${g.id}/decline`);
    await loadMine();
  });
  const toggleRequest = (g: FoundGroup) => run(g.id, async () => {
    if (g.requested) await api.delete(`/groups/${g.id}/request`);
    else await api.post(`/groups/${g.id}/request`);
    setFound((list) => list.map((x) => (x.id === g.id ? { ...x, requested: !g.requested } : x)));
  });

  return (
    <View style={s.screen}>
      <View style={s.header}>
        <View style={s.headerRow}>
          <Pressable onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} style={s.back}>
            <Text style={s.backText}>←</Text>
          </Pressable>
          <Text style={s.title}>Groups</Text>
          <Pressable style={s.newBtn} onPress={() => router.push('/groups/new' as any)}>
            <Text style={s.newBtnText}>+ New</Text>
          </Pressable>
        </View>

        <View style={s.search}>
          <Text style={s.searchIcon}>⌕</Text>
          <TextInput
            style={s.searchInput}
            value={q}
            onChangeText={setQ}
            placeholder={tab === 'mine' ? 'Search my groups' : 'Search all groups'}
            placeholderTextColor="#94a3b8"
            autoCorrect={false}
            autoCapitalize="none"
          />
          {!!q && (
            <Pressable onPress={() => setQ('')} hitSlop={8}><Text style={s.clear}>✕</Text></Pressable>
          )}
        </View>

        <View style={s.tabs}>
          {([['mine', 'My groups', groups.length], ['discover', 'Discover', null]] as const).map(([key, label, n]) => {
            const on = tab === key;
            return (
              <Pressable key={key} style={[s.tab, on && s.tabOn]} onPress={() => setTab(key)}>
                <Text style={[s.tabText, on && s.tabTextOn]}>{label}{n ? ` · ${n}` : ''}</Text>
              </Pressable>
            );
          })}
        </View>
      </View>

            <ScrollView
        contentContainerStyle={s.body}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={["#0f766e"]} tintColor="#0f766e" />}
      >
        {error && <Text style={s.error}>{error}</Text>}

        {tab === 'mine' ? (
          loading ? <ActivityIndicator color={TEAL} style={{ marginTop: 30 }} /> : (
            <>
              {invites.length > 0 && <Text style={s.section}>Invitations</Text>}
              {invites.map((g) => (
                <View key={g.id} style={[s.card, s.inviteCard]}>
                  <GroupThumb slug={g.regionSlug} name={g.name} />
                  <View style={{ flex: 1 }}>
                    <Text style={s.cardTitle}>{g.name}</Text>
                    <Text style={s.meta}>{g.acceptedCount} members · invited you</Text>
                    <View style={s.btnRow}>
                      <Pressable style={[s.btn, busyId === g.id && s.dim]} disabled={busyId === g.id} onPress={() => accept(g)}>
                        <Text style={s.btnText}>Join</Text>
                      </Pressable>
                      <Pressable style={[s.btnGhost, busyId === g.id && s.dim]} disabled={busyId === g.id} onPress={() => decline(g)}>
                        <Text style={s.btnGhostText}>Decline</Text>
                      </Pressable>
                    </View>
                  </View>
                </View>
              ))}

              {invites.length > 0 && joined.length > 0 && <Text style={s.section}>Your groups</Text>}
              {joined.map((g) => (
                <Pressable key={g.id} style={s.card} onPress={() => router.push(`/groups/${g.id}` as any)}>
                  <GroupThumb slug={g.regionSlug} name={g.name} />
                  <View style={{ flex: 1 }}>
                    <View style={s.titleRow}>
                      <Text style={s.cardTitle} numberOfLines={1}>{g.name}</Text>
                      {g.isOwner && <Text style={s.ownerTag}>Owner</Text>}
                    </View>
                    <Text style={s.meta}>
                      {g.acceptedCount}/{g.maxMembers} members{city(g.regionSlug) ? ` · ${city(g.regionSlug)}` : ''}
                    </Text>
                    {!!g.requestCount && <Text style={s.alert}>{g.requestCount} want to join</Text>}
                    <View style={s.btnRow}>
                      <Pressable style={s.pillBtn} onPress={() => router.push(`/group-chat/${g.id}` as any)}>
                        <Text style={s.pillBtnText}>💬 Chat</Text>
                      </Pressable>
                      <Pressable style={s.pillBtn} onPress={() => router.push(`/group-trips/${g.id}` as any)}>
                        <Text style={s.pillBtnText}>🗺️ Trips</Text>
                      </Pressable>
                    </View>
                  </View>
                </Pressable>
              ))}

              {mine.length === 0 && (
                <Empty
                  icon={q ? '🔍' : '👥'}
                  title={q ? 'No group with this name' : 'No groups yet'}
                  text={q ? 'Try Discover to search all groups.' : 'Create one, or find people like you in Discover.'}
                  action={q ? 'Search in Discover' : 'Discover groups'}
                  onAction={() => setTab('discover')}
                />
              )}
            </>
          )
        ) : (
          <>
            <Text style={s.section}>{q.trim() ? `Results for "${q.trim()}"` : 'Suggested for you'}</Text>
            {!q.trim() && <Text style={s.sub}>Groups whose members like what you like.</Text>}
            {searching && <ActivityIndicator color={TEAL} style={{ marginTop: 20 }} />}
            {!searching && found.map((g) => (
              <View key={g.id} style={s.card}>
                <GroupThumb slug={g.regionSlug} name={g.name} />
                <View style={{ flex: 1 }}>
                  <View style={s.titleRow}>
                    <Text style={s.cardTitle} numberOfLines={1}>{g.name}</Text>
                    {g.matchPct > 0 && <Text style={s.match}>{g.matchPct}% match</Text>}
                  </View>
                  <Text style={s.meta}>
                    {g.memberCount}/{g.maxMembers} members{g.ownerName ? ` · by ${g.ownerName}` : ''}
                  </Text>
                  {g.sharedInterests.length > 0 && (
                    <View style={s.chips}>
                      {g.sharedInterests.slice(0, 3).map((c) => (
                        <Text key={c} style={s.chip}>{categoryLabel(c)}</Text>
                      ))}
                    </View>
                  )}
                  <View style={s.btnRow}>
                    {g.full ? (
                      <Text style={s.full}>Group is full</Text>
                    ) : (
                      <Pressable
                        style={[g.requested ? s.btnGhost : s.btn, busyId === g.id && s.dim]}
                        disabled={busyId === g.id}
                        onPress={() => toggleRequest(g)}
                      >
                        <Text style={g.requested ? s.btnGhostText : s.btnText}>
                          {g.requested ? '✓ Requested · Cancel' : 'Ask to join'}
                        </Text>
                      </Pressable>
                    )}
                  </View>
                </View>
              </View>
            ))}
            {!searching && found.length === 0 && (
              <Empty
                icon="🧭"
                title={q.trim() ? 'No group found' : 'No suggestions yet'}
                text={q.trim() ? 'Check the spelling or try another name.' : 'Add more interests to your profile, or start your own group.'}
                action="+ Create a group"
                onAction={() => router.push('/groups/new' as any)}
              />
            )}
          </>
        )}
      </ScrollView>
    </View>
  );
}

function GroupThumb({ slug, name }: { slug?: string | null; name: string }) {
  const img = cityImage(slug);
  return img ? (
    <Image source={img} style={s.thumb} />
  ) : (
    <View style={[s.thumb, s.thumbEmpty]}><Text style={s.thumbText}>{name.charAt(0).toUpperCase()}</Text></View>
  );
}

function Empty({ icon, title, text, action, onAction }: { icon: string; title: string; text: string; action: string; onAction: () => void }) {
  return (
    <View style={s.empty}>
      <Text style={{ fontSize: 40 }}>{icon}</Text>
      <Text style={s.emptyTitle}>{title}</Text>
      <Text style={s.emptyText}>{text}</Text>
      <Pressable style={[s.btn, { marginTop: 12 }]} onPress={onAction}>
        <Text style={s.btnText}>{action}</Text>
      </Pressable>
    </View>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#f7f6f2' },
  header: { paddingHorizontal: 20, paddingTop: 48, paddingBottom: 12, backgroundColor: '#fff', borderBottomWidth: 1, borderBottomColor: '#e7e5e4' },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  back: { width: 38, height: 38, borderRadius: 19, backgroundColor: '#f1f5f9', alignItems: 'center', justifyContent: 'center' },
  backText: { fontSize: 18, fontWeight: '700', color: '#0f172a' },
  title: { flex: 1, fontSize: 24, fontWeight: '800', color: '#0f172a' },
  newBtn: { backgroundColor: TEAL, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 8 },
  newBtnText: { color: '#fff', fontWeight: '800' },

  search: {
    flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 14,
    backgroundColor: '#f1f5f9', borderRadius: 14, paddingHorizontal: 12,
  },
  searchIcon: { fontSize: 18, color: '#64748b' },
  searchInput: { flex: 1, paddingVertical: 11, fontSize: 15, color: '#0f172a' },
  clear: { color: '#64748b', fontWeight: '800' },

  tabs: { flexDirection: 'row', backgroundColor: '#f1f5f9', borderRadius: 12, padding: 4, marginTop: 12 },
  tab: { flex: 1, borderRadius: 9, paddingVertical: 9, alignItems: 'center' },
  tabOn: { backgroundColor: '#fff', shadowColor: '#000', shadowOpacity: 0.08, shadowRadius: 4, shadowOffset: { width: 0, height: 1 }, elevation: 1 },
  tabText: { fontWeight: '700', color: '#64748b' },
  tabTextOn: { color: '#0f172a' },

  body: { padding: 20, paddingBottom: 60, width: '100%', maxWidth: 760, alignSelf: 'center' },
  section: { fontSize: 13, fontWeight: '800', color: '#64748b', letterSpacing: 0.5, textTransform: 'uppercase', marginBottom: 6, marginTop: 6 },
  sub: { color: '#94a3b8', marginBottom: 10, fontSize: 13 },
  error: { color: '#b91c1c', marginBottom: 10 },

  card: {
    flexDirection: 'row', gap: 12, backgroundColor: '#fff', borderRadius: 18, padding: 12, marginBottom: 10,
    borderWidth: 1, borderColor: '#e7e5e4',
  },
  inviteCard: { borderColor: '#99f6e4', backgroundColor: '#f0fdfa' },
  thumb: { width: 64, height: 64, borderRadius: 14 },
  thumbEmpty: { backgroundColor: '#134e4a', alignItems: 'center', justifyContent: 'center' },
  thumbText: { color: '#fff', fontSize: 24, fontWeight: '800' },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  cardTitle: { fontSize: 16, fontWeight: '800', color: '#0f172a', flexShrink: 1 },
  ownerTag: { fontSize: 11, fontWeight: '800', color: '#7c2d12', backgroundColor: '#ffedd5', borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2, overflow: 'hidden' },
  match: { fontSize: 11, fontWeight: '800', color: '#115e59', backgroundColor: '#ccfbf1', borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2, overflow: 'hidden' },
  meta: { color: '#64748b', fontSize: 13, marginTop: 2 },
  alert: { color: '#b45309', fontWeight: '700', fontSize: 12.5, marginTop: 4 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 6 },
  chip: { fontSize: 11.5, fontWeight: '600', color: '#334155', backgroundColor: '#f1f5f9', borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3, overflow: 'hidden' },
  btnRow: { flexDirection: 'row', gap: 8, marginTop: 10, flexWrap: 'wrap', alignItems: 'center' },
  btn: { backgroundColor: TEAL, borderRadius: 999, paddingHorizontal: 16, paddingVertical: 8 },
  btnText: { color: '#fff', fontWeight: '800', fontSize: 13 },
  btnGhost: { borderWidth: 1, borderColor: '#99f6e4', backgroundColor: '#f0fdfa', borderRadius: 999, paddingHorizontal: 14, paddingVertical: 7 },
  btnGhostText: { color: TEAL, fontWeight: '800', fontSize: 13 },
  pillBtn: { backgroundColor: '#f1f5f9', borderRadius: 999, paddingHorizontal: 12, paddingVertical: 7 },
  pillBtnText: { color: '#0f172a', fontWeight: '700', fontSize: 13 },
  full: { color: '#94a3b8', fontWeight: '700' },
  dim: { opacity: 0.5 },

  empty: { alignItems: 'center', paddingVertical: 36, paddingHorizontal: 20 },
  emptyTitle: { fontSize: 17, fontWeight: '800', color: '#0f172a', marginTop: 8 },
  emptyText: { color: '#64748b', textAlign: 'center', marginTop: 4 },
});