// One group trip (id = group id, ?itineraryId = which trip; default the latest).
// Shows: photo header, fairness card (how much the plan fits each member), day tabs, map,
// and for every place a short "why it is here" (everyone likes it / whose turn it was) with each member's match.
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, ImageBackground, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import LeafletMap from '../../../components/LeafletMap';
import { MapMarker } from '../../../components/leafletHtml';
import { confirmAction, errMsg } from '../../../components/ui';
import { FairnessCard, MemberScore, PlaceWhy, Satisfaction, ScoreLegend, useGroupNames } from '../../../components/GroupWhy';
import { deleteGroupTrip, fetchGroupTrip, fetchGroupTrips, regenerateGroupTrip, regionName } from '../../../services/groupTrips';
import { cityImage } from '../../../constants/destinations';
import { formatDay, formatShort } from '../../../utils/dates';
import { categoryLabel } from '../../../utils/labels';

type Place = {
  name: string; kind?: string; location?: { lat: number; lon: number };
  visitMinutes?: number; travelMinutesFromPrevious?: number;
  source?: 'consensus' | 'roundrobin' | 'solo' | 'manual';
  selectedFor?: string | null; memberScores?: MemberScore[]; reason?: string; matched?: string[];
};
type Day = { day: number; date?: string; places: Place[] };
type Itin = {
  _id: string; regionSlug?: string; days: Day[]; satisfaction?: Satisfaction[]; warnings?: string[];
  startDate?: string; endDate?: string; travelTimeSource?: string;
};

const TEAL = '#0f766e';
const DAY_COLORS = ['#0f766e', '#16a34a', '#ea580c', '#9333ea', '#dc2626', '#0891b2', '#ca8a04'];
const colorOf = (d: number) => DAY_COLORS[(d - 1) % DAY_COLORS.length];

export default function GroupItineraryScreen() {
  const { id, itineraryId } = useLocalSearchParams<{ id: string; itineraryId?: string }>();
  const router = useRouter();
  const [it, setIt] = useState<Itin | null>(null);
  const [isOwner, setIsOwner] = useState(false);
  const [tripCount, setTripCount] = useState(0);
  const [sel, setSel] = useState(1);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
    const [memberNames, setMemberNames] = useState<Record<string, string>>({});
      const [refreshing, setRefreshing] = useState(false);
  const nameOf = useGroupNames(String(id), memberNames);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const list = await fetchGroupTrips(String(id));
        const wanted = itineraryId ? String(itineraryId) : list.latestId ?? list.trips[0]?.id;
        if (!wanted) throw new Error('No trip yet');
        const one = await fetchGroupTrip(String(id), wanted);
        if (alive) {
          setIt(one.itinerary);
          setIsOwner(one.isOwner);
          setMemberNames(one.memberNames ?? {});
          setTripCount(list.trips.length);
          setSel((cur) => (one.itinerary.days.some((d: Day) => d.day === cur) ? cur : one.itinerary.days[0]?.day ?? 1));
        }
      } catch (e) {
        if (alive) setError(errMsg(e, 'Could not load the trip'));
      } finally {
                if (alive) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    })();
    return () => { alive = false; };
  }, [id, itineraryId, reloadKey]);

  const regenerate = () =>
    it && confirmAction('Regenerate trip', 'Build this trip again with the current members? Manual edits will be lost.', async () => {
      setBusy(true);
      setError(null);
      try {
        await regenerateGroupTrip(String(id), it._id);
        setReloadKey((k) => k + 1);
      } catch (e) {
        setError(errMsg(e, 'Could not regenerate the trip'));
      } finally {
        setBusy(false);
      }
    });

  const remove = () =>
    it && confirmAction('Delete trip', 'Delete this trip for everyone in the group?', async () => {
      setBusy(true);
      try {
        await deleteGroupTrip(String(id), it._id);
        router.replace(`/group-trips/${id}?list=1` as any);
      } catch (e) {
        setError(errMsg(e, 'Could not delete the trip'));
        setBusy(false);
      }
    });

  const day = it?.days.find((d) => d.day === sel);
  const markers: MapMarker[] = useMemo(
    () =>
      (day?.places ?? [])
        .filter((p) => p.location && Number.isFinite(p.location.lat) && Number.isFinite(p.location.lon))
        .map((p, i) => ({ lat: p.location!.lat, lon: p.location!.lon, label: p.name, num: i + 1, color: colorOf(sel) })),
    [day, sel]
  );

  if (loading) return <ActivityIndicator style={{ marginTop: 80 }} color={TEAL} />;

  const back = () => (router.canGoBack() ? router.back() : router.replace('/' as any));

  if (!it) {
    return (
      <View style={s.emptyScreen}>
        <Pressable onPress={back} style={s.backDark}><Text style={s.backDarkText}>←</Text></Pressable>
        <Text style={{ fontSize: 44, marginTop: 30 }}>🗺️</Text>
        <Text style={s.emptyTitle}>No group trip yet</Text>
        <Text style={s.emptyText}>{error ?? 'The group owner can plan one.'}</Text>
      </View>
    );
  }

  const placeCount = it.days.reduce((a, d) => a + d.places.length, 0);
  const everyone = it.days.reduce((a, d) => a + d.places.filter((p) => p.source === 'consensus').length, 0);
  const img = cityImage(it.regionSlug);
  const visit = (day?.places ?? []).reduce((a, p) => a + (p.visitMinutes ?? 0), 0);
  const travel = (day?.places ?? []).reduce((a, p) => a + (p.travelMinutesFromPrevious ?? 0), 0);

  const heroInner = (
    <View style={s.heroShade}>
      <View style={s.heroTop}>
        <Pressable onPress={back} style={s.back}><Text style={s.backText}>←</Text></Pressable>
        <View style={s.groupTag}><Text style={s.groupTagText}>👥 Group trip</Text></View>
      </View>
      <View>
        <Text style={s.heroCity}>{regionName(it.regionSlug)}</Text>
        {it.startDate && it.endDate && (
          <Text style={s.heroDates}>{formatDay(it.startDate)} – {formatDay(it.endDate)}</Text>
        )}
      </View>
    </View>
  );

  return (
        <ScrollView
      style={{ backgroundColor: '#f7f6f2' }}
      contentContainerStyle={s.page}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => { setRefreshing(true); setError(null); setReloadKey((k) => k + 1); }}
          colors={["#0f766e"]}
          tintColor="#0f766e"
        />
      }
    >
      {img ? (
        <ImageBackground source={img} resizeMode="cover" style={s.hero} imageStyle={{ width: '100%', height: '100%' }}>{heroInner}</ImageBackground>
      ) : (
        <View style={[s.hero, { backgroundColor: '#134e4a' }]}>{heroInner}</View>
      )}

      <View style={s.body}>
        {/* quick numbers */}
        <View style={s.stats}>
          <Stat n={it.days.length} label="days" />
          <Stat n={placeCount} label="places" />
          <Stat n={everyone} label="everyone likes" />
          <Stat n={it.satisfaction?.length ?? 0} label="members" />
        </View>

        {isOwner && (
          <View style={s.actions}>
            <Pressable style={[s.action, s.actionMain]} onPress={() => router.push(`/itinerary/${it._id}?edit=1` as any)} disabled={busy}>
              <Text style={[s.actionText, { color: '#fff' }]}>✎ Edit</Text>
            </Pressable>
            <Pressable style={s.action} onPress={regenerate} disabled={busy}>
              <Text style={s.actionText}>{busy ? 'Working…' : '↻ Regenerate'}</Text>
            </Pressable>
            <Pressable style={[s.action, { borderColor: '#fecaca' }]} onPress={remove} disabled={busy}>
              <Text style={[s.actionText, { color: '#b91c1c' }]}>Delete</Text>
            </Pressable>
          </View>
        )}
        {tripCount > 1 && (
          <Pressable onPress={() => router.push(`/group-trips/${id}?list=1` as any)}>
            <Text style={s.link}>All {tripCount} trips of this group ›</Text>
          </Pressable>
        )}
        {error && <Text style={s.error}>{error}</Text>}

        <FairnessCard satisfaction={it.satisfaction} nameOf={nameOf} />

        {/* days */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 18 }} contentContainerStyle={{ gap: 8 }}>
          {it.days.map((d) => {
            const on = d.day === sel;
            return (
              <Pressable key={d.day} style={[s.dayTab, on && { backgroundColor: colorOf(d.day), borderColor: colorOf(d.day) }]} onPress={() => setSel(d.day)}>
                <Text style={[s.dayTabText, on && { color: '#fff' }]}>Day {d.day}</Text>
                {d.date && <Text style={[s.dayTabDate, on && { color: '#fff' }]}>{formatShort(d.date)}</Text>}
              </Pressable>
            );
          })}
        </ScrollView>

        {markers.length > 0 && (
          <View style={s.mapWrap}><LeafletMap markers={markers} height={230} /></View>
        )}

        {day && (
          <>
            <Text style={s.daySummary}>
              {day.places.length} places · {Math.round(visit / 60 * 10) / 10} h visiting · {Math.round(travel)} min on the road
            </Text>
            {day.places.length === 0 && <Text style={s.muted}>No places on this day.</Text>}
            {day.places.map((p, i) => (
              <View key={`${day.day}-${i}`} style={s.placeWrap}>
                {i > 0 && (
                  <View style={s.leg}>
                    <View style={s.legLine} />
                    <Text style={s.legText}>🚗 {Math.round(p.travelMinutesFromPrevious ?? 0)} min</Text>
                  </View>
                )}
                <View style={s.place}>
                  <View style={s.placeTop}>
                    <View style={[s.num, { backgroundColor: colorOf(day.day) }]}><Text style={s.numText}>{i + 1}</Text></View>
                    <View style={{ flex: 1 }}>
                      <Text style={s.placeName}>{p.name}</Text>
                      <Text style={s.placeMeta}>
                        {categoryLabel(p.matched?.[0] ?? '') || (p.kind ?? '').replace(/_/g, ' ')} · {p.visitMinutes ?? 0} min
                      </Text>
                    </View>
                  </View>
                  <PlaceWhy place={p} nameOf={nameOf} />
                </View>
              </View>
            ))}
            <ScoreLegend />
          </>
        )}

        {!!it.warnings?.length && (
          <View style={s.notes}>
            {it.warnings.map((w, i) => <Text key={i} style={s.note}>• {w}</Text>)}
          </View>
        )}

        <View style={s.bottomRow}>
          <Pressable style={[s.bottomBtn, { backgroundColor: TEAL }]} onPress={() => router.push(`/group-chat/${id}` as any)}>
            <Text style={s.bottomBtnText}>💬 Discuss in chat</Text>
          </Pressable>
          <Pressable style={[s.bottomBtn, { backgroundColor: '#0f172a' }]} onPress={() => router.push(`/assistant?groupId=${id}` as any)}>
            <Text style={s.bottomBtnText}>✨ Ask AI why</Text>
          </Pressable>
        </View>
      </View>
    </ScrollView>
  );
}

function Stat({ n, label }: { n: number; label: string }) {
  return (
    <View style={s.stat}>
      <Text style={s.statN}>{n}</Text>
      <Text style={s.statLabel}>{label}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  page: { paddingBottom: 60 },
  hero: { height: 230, width: '100%' },
  heroShade: { flex: 1, padding: 20, paddingTop: 44, justifyContent: 'space-between', backgroundColor: 'rgba(15,23,42,0.4)' },
  heroTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  back: { width: 38, height: 38, borderRadius: 19, backgroundColor: 'rgba(255,255,255,0.9)', alignItems: 'center', justifyContent: 'center' },
  backText: { fontSize: 18, fontWeight: '700', color: '#0f172a' },
  groupTag: { backgroundColor: '#ede9fe', borderRadius: 999, paddingHorizontal: 12, paddingVertical: 5 },
  groupTagText: { color: '#6d28d9', fontWeight: '800', fontSize: 12.5 },
  heroCity: { color: '#fff', fontSize: 32, fontWeight: '800' },
  heroDates: { color: 'rgba(255,255,255,0.9)', fontWeight: '600', marginTop: 2 },

  body: { paddingHorizontal: 20, marginTop: -26, width: '100%', maxWidth: 860, alignSelf: 'center' },
  stats: {
    flexDirection: 'row', backgroundColor: '#fff', borderRadius: 20, paddingVertical: 14,
    shadowColor: '#0f172a', shadowOpacity: 0.08, shadowRadius: 12, shadowOffset: { width: 0, height: 4 }, elevation: 3,
  },
  stat: { flex: 1, alignItems: 'center' },
  statN: { fontSize: 20, fontWeight: '800', color: '#0f172a' },
  statLabel: { fontSize: 11.5, color: '#64748b', marginTop: 2, textAlign: 'center' },

  actions: { flexDirection: 'row', gap: 8, marginTop: 14, flexWrap: 'wrap' },
  action: { borderWidth: 1, borderColor: '#cbd5e1', borderRadius: 999, paddingHorizontal: 16, paddingVertical: 9, backgroundColor: '#fff' },
  actionMain: { backgroundColor: TEAL, borderColor: TEAL },
  actionText: { fontWeight: '800', color: '#0f172a', fontSize: 13 },
  link: { color: TEAL, fontWeight: '700', marginTop: 12 },
  error: { color: '#b91c1c', marginTop: 10 },

  dayTab: { borderWidth: 1, borderColor: '#e2e8f0', borderRadius: 14, paddingHorizontal: 16, paddingVertical: 8, backgroundColor: '#fff', alignItems: 'center' },
  dayTabText: { fontWeight: '800', color: '#0f172a' },
  dayTabDate: { fontSize: 11, color: '#64748b', marginTop: 1 },
  mapWrap: { borderRadius: 18, overflow: 'hidden', marginTop: 14 },
  daySummary: { color: '#475569', fontWeight: '600', marginTop: 14, marginBottom: 4 },
  muted: { color: '#64748b', marginTop: 8 },

  placeWrap: {},
  leg: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: 26, height: 30 },
  legLine: { width: 2, height: 30, backgroundColor: '#e2e8f0' },
  legText: { color: '#94a3b8', fontSize: 12, fontWeight: '600' },
  place: { backgroundColor: '#fff', borderRadius: 18, padding: 14, borderWidth: 1, borderColor: '#e7e5e4', marginTop: 6 },
  placeTop: { flexDirection: 'row', gap: 12, alignItems: 'center' },
  num: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  numText: { color: '#fff', fontWeight: '800' },
  placeName: { fontSize: 16, fontWeight: '800', color: '#0f172a' },
  placeMeta: { color: '#64748b', fontSize: 12.5, marginTop: 2, textTransform: 'capitalize' },

  notes: { backgroundColor: '#fffbeb', borderRadius: 14, padding: 12, marginTop: 16, borderWidth: 1, borderColor: '#fde68a' },
  note: { color: '#92400e', fontSize: 13, marginTop: 2 },
  bottomRow: { flexDirection: 'row', gap: 10, marginTop: 22 },
  bottomBtn: { flex: 1, borderRadius: 16, paddingVertical: 14, alignItems: 'center' },
  bottomBtnText: { color: '#fff', fontWeight: '800' },

  emptyScreen: { flex: 1, alignItems: 'center', padding: 20, paddingTop: 48, backgroundColor: '#f7f6f2' },
  backDark: { alignSelf: 'flex-start', width: 38, height: 38, borderRadius: 19, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' },
  backDarkText: { fontSize: 18, fontWeight: '700' },
  emptyTitle: { fontSize: 18, fontWeight: '800', color: '#0f172a', marginTop: 8 },
  emptyText: { color: '#64748b', marginTop: 4, textAlign: 'center' },
});