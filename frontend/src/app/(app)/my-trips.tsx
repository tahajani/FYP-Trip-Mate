// My trips: my solo trips and the trips of my groups, each with a Solo or Group tag.
// A group trip opens the group trip screen (with the fairness details); a solo trip opens the editor.
// Only the person who created a trip can delete it.
import { useCallback, useState } from 'react';
import { ActivityIndicator, FlatList, ImageBackground, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import api from '../../services/api';
import { confirmAction, errMsg } from '../../components/ui';
import { formatDay } from '../../utils/dates';
import { cityImage } from '../../constants/destinations';

type TripRow = {
  _id: string;
  type?: 'solo' | 'group';
  groupId?: string | null;
  groupName?: string | null;
  isOwner?: boolean;
  startDate?: string;
  endDate?: string;
  dayCount?: number;
  regionSlug?: string;
  days: { places: unknown[] }[];
};
type Filter = 'all' | 'solo' | 'group';

const TEAL = '#0f766e';
const cityName = (slug?: string) => (slug ? slug.charAt(0).toUpperCase() + slug.slice(1) : 'Trip');
const isGroup = (t: TripRow) => t.type === 'group' && !!t.groupId;

export default function MyTripsScreen() {
  const router = useRouter();
  const [trips, setTrips] = useState<TripRow[]>([]);
  const [filter, setFilter] = useState<Filter>('all');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (pull = false) => {
    pull ? setRefreshing(true) : setLoading(true);
    setError(null);
    try {
      const { data } = await api.get('/itineraries'); // newest first
      setTrips(data);
    } catch (e) {
      setError(errMsg(e, 'Could not load your trips'));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const remove = (t: TripRow) =>
    confirmAction('Delete trip', isGroup(t) ? 'Delete this trip for everyone in the group?' : 'Delete this trip permanently?', async () => {
      setDeletingId(t._id);
      setError(null);
      try {
        await api.delete(`/itineraries/${t._id}`);
        setTrips((prev) => prev.filter((x) => x._id !== t._id));
      } catch (e) {
        setError(errMsg(e, 'Could not delete the trip'));
      } finally {
        setDeletingId(null);
      }
    });

  const open = (t: TripRow) =>
    router.push((isGroup(t) ? `/group-itinerary/${t.groupId}?itineraryId=${t._id}` : `/itinerary/${t._id}`) as any);

  const counts = { all: trips.length, solo: trips.filter((t) => !isGroup(t)).length, group: trips.filter(isGroup).length };
  const shown = trips.filter((t) => filter === 'all' || (filter === 'group') === isGroup(t));

  if (loading) return <ActivityIndicator style={{ marginTop: 80 }} color={TEAL} />;

  return (
    <View style={s.screen}>
      <View style={s.header}>
        <View style={s.headerRow}>
          <Pressable onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} style={s.back}>
            <Text style={s.backText}>←</Text>
          </Pressable>
          <Text style={s.title}>My trips</Text>
          <Pressable style={s.newBtn} onPress={() => router.push('/plan-trip' as any)}>
            <Text style={s.newBtnText}>+ New</Text>
          </Pressable>
        </View>
        <View style={s.filters}>
          {(['all', 'solo', 'group'] as Filter[]).map((f) => (
            <Pressable key={f} style={[s.filter, filter === f && s.filterOn]} onPress={() => setFilter(f)}>
              <Text style={[s.filterText, filter === f && s.filterTextOn]}>
                {f === 'all' ? 'All' : f === 'solo' ? '🧍 Solo' : '👥 Group'} · {counts[f]}
              </Text>
            </Pressable>
          ))}
        </View>
      </View>

      {error && <Text style={s.error}>{error}</Text>}

      <FlatList
        data={shown}
        keyExtractor={(t) => t._id}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load(true)} />}
        contentContainerStyle={s.list}
        ListEmptyComponent={
          !error ? (
            <View style={s.empty}>
              <Text style={{ fontSize: 44 }}>🗺️</Text>
              <Text style={s.emptyTitle}>{filter === 'group' ? 'No group trips yet' : 'No trips yet'}</Text>
              <Pressable style={s.cta} onPress={() => router.push('/plan-trip' as any)}>
                <Text style={s.ctaText}>Plan a trip</Text>
              </Pressable>
            </View>
          ) : undefined
        }
        renderItem={({ item }) => {
          const group = isGroup(item);
          const dayCount = item.dayCount ?? item.days.length;
          const places = item.days.reduce((a, d) => a + d.places.length, 0);
          const img = cityImage(item.regionSlug);
          const content = (
            <View style={s.shade}>
              <View style={[s.tag, group ? s.tagGroup : s.tagSolo]}>
                <Text style={[s.tagText, { color: group ? '#6d28d9' : '#115e59' }]}>{group ? '👥 Group' : '🧍 Solo'}</Text>
              </View>
              <Text style={s.city}>{cityName(item.regionSlug)}</Text>
            </View>
          );
          return (
            <Pressable style={s.card} onPress={() => open(item)}>
              {img ? (
                <ImageBackground source={img} resizeMode="cover" style={s.photo} imageStyle={{ width: '100%', height: '100%' }}>{content}</ImageBackground>
              ) : (
                <View style={[s.photo, { backgroundColor: '#134e4a' }]}>{content}</View>
              )}
              <View style={s.info}>
                <Text style={s.dates}>
                  {item.startDate && item.endDate ? `${formatDay(item.startDate)} – ${formatDay(item.endDate)}` : `${dayCount}-day trip`}
                </Text>
                <Text style={s.meta}>
                  {dayCount} day{dayCount === 1 ? '' : 's'} · {places} places
                  {group && item.groupName ? ` · ${item.groupName}` : ''}
                </Text>
                <View style={s.row}>
                  <Text style={s.openText}>Open ›</Text>
                  {item.isOwner !== false ? (
                    <Pressable onPress={() => remove(item)} disabled={deletingId === item._id} hitSlop={8}>
                      <Text style={s.delText}>{deletingId === item._id ? 'Deleting…' : 'Delete'}</Text>
                    </Pressable>
                  ) : (
                    <Text style={s.memberText}>Planned by the group owner</Text>
                  )}
                </View>
              </View>
            </Pressable>
          );
        }}
      />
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
  filters: { flexDirection: 'row', gap: 8, marginTop: 12 },
  filter: { borderRadius: 999, paddingHorizontal: 12, paddingVertical: 7, backgroundColor: '#f1f5f9' },
  filterOn: { backgroundColor: '#0f172a' },
  filterText: { fontWeight: '700', color: '#475569', fontSize: 13 },
  filterTextOn: { color: '#fff' },

  list: { padding: 20, paddingBottom: 60, gap: 14, width: '100%', maxWidth: 760, alignSelf: 'center' },
  error: { color: '#b91c1c', marginHorizontal: 20, marginTop: 10 },
  card: { backgroundColor: '#fff', borderRadius: 20, overflow: 'hidden', borderWidth: 1, borderColor: '#e7e5e4' },
  photo: { height: 120 },
  shade: { flex: 1, justifyContent: 'space-between', padding: 12, backgroundColor: 'rgba(15,23,42,0.3)' },
  tag: { alignSelf: 'flex-start', borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  tagSolo: { backgroundColor: '#ccfbf1' },
  tagGroup: { backgroundColor: '#ede9fe' },
  tagText: { fontWeight: '800', fontSize: 12 },
  city: { color: '#fff', fontSize: 22, fontWeight: '800' },
  info: { padding: 14 },
  dates: { fontWeight: '800', color: '#0f172a', fontSize: 15 },
  meta: { color: '#64748b', fontSize: 13, marginTop: 3 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 10 },
  openText: { color: TEAL, fontWeight: '800' },
  delText: { color: '#b91c1c', fontWeight: '700', fontSize: 13 },
  memberText: { color: '#94a3b8', fontSize: 12 },

  empty: { alignItems: 'center', marginTop: 40 },
  emptyTitle: { fontSize: 17, fontWeight: '800', color: '#0f172a', marginTop: 8 },
  cta: { backgroundColor: TEAL, borderRadius: 999, paddingVertical: 12, paddingHorizontal: 20, marginTop: 14 },
  ctaText: { color: '#fff', fontWeight: '800' },
});