// Plan a trip: one form for a solo trip or a group trip.
// Solo  -> POST /itineraries/solo                 (your interests)
// Group -> POST /groups/:id/itinerary             (everyone's interests, owner only, 2+ members)
// Open with ?region=lahore to pre-select a city, or ?mode=group&groupId=<id> from a group page.
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, ImageBackground, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import api from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import DateField from '../../components/DateField';
import { addDaysISO, daysInclusive, formatDay, todayLocalISO } from '../../utils/dates';
import { categoryLabel } from '../../utils/labels';
import { cityImage } from '../../constants/destinations';

type Region = { _id: string; slug: string; name?: string };
type MyGroup = { id: string; name: string; isOwner: boolean; myStatus: string; acceptedCount: number; maxMembers: number };
type Mode = 'solo' | 'group';

const MAX_DAYS = 14; // same limit as the backend
const TEAL = '#0f766e';

export default function PlanTrip() {
  const router = useRouter();
  const { user } = useAuth();
  const params = useLocalSearchParams<{ region?: string; mode?: string; groupId?: string }>();
  const today = useMemo(() => todayLocalISO(), []);

  const [mode, setMode] = useState<Mode>(params.mode === 'group' ? 'group' : 'solo');
  const [regions, setRegions] = useState<Region[]>([]);
  const [region, setRegion] = useState<string | null>(null);
  const [groups, setGroups] = useState<MyGroup[]>([]);
  const [groupId, setGroupId] = useState<string | null>(params.groupId ? String(params.groupId) : null);
  const [start, setStart] = useState(today);
  const [end, setEnd] = useState(addDaysISO(today, 1));
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      try {
        const [{ data: rs }, gs] = await Promise.all([
          api.get('/places/regions'),
          api.get('/groups').then((r) => r.data as MyGroup[]).catch(() => [] as MyGroup[]),
        ]);
        setRegions(rs);
        const wanted = rs.find((r: Region) => r.slug === params.region);
        setRegion(wanted ? wanted.slug : rs[0]?.slug ?? null);
        // only groups I own can plan a group trip
        const owned = gs.filter((g) => g.isOwner && g.myStatus === 'accepted');
        setGroups(owned);
        setGroupId((cur) => cur ?? owned.find((g) => g.acceptedCount >= 2)?.id ?? owned[0]?.id ?? null);
      } catch (e: any) {
        setError(e?.response?.data?.message ?? 'Could not load cities');
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const days = daysInclusive(start, end);
  const problem =
    days < 1 ? 'The end date is before the start date.'
    : days > MAX_DAYS ? `At most ${MAX_DAYS} days.`
    : null;

  const group = groups.find((g) => g.id === groupId) ?? null;
  const groupProblem =
    mode !== 'group' ? null
    : !group ? 'Choose a group'
    : group.acceptedCount < 2 ? 'This group needs at least 2 members'
    : null;
  const blocked = busy || !region || !!problem || !!groupProblem;

  const onStart = (iso: string) => {
    setStart(iso);
    if (daysInclusive(iso, end) < 1) setEnd(iso);
  };

  const generate = async () => {
    if (blocked) return;
    setBusy(true);
    setError(null);
    try {
      if (mode === 'solo') {
        const { data } = await api.post('/itineraries/solo', { regionSlug: region, startDate: start, endDate: end });
        router.replace({ pathname: '/itinerary/[id]', params: { id: data.itinerary._id } });
      } else {
        const { data } = await api.post(`/groups/${groupId}/itinerary`, { regionSlug: region, startDate: start, endDate: end });
        router.replace(`/group-itinerary/${groupId}?itineraryId=${data.itinerary._id}` as any);
      }
    } catch (e: any) {
      setError(e?.response?.data?.message ?? e?.message ?? 'Could not create the trip');
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <ActivityIndicator style={{ marginTop: 80 }} color={TEAL} />;

  return (
    <ScrollView style={{ backgroundColor: '#f7f6f2' }} contentContainerStyle={s.container}>
      <Pressable onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} style={s.back}>
        <Text style={s.backText}>←</Text>
      </Pressable>
      <Text style={s.title}>Plan a trip</Text>

      {/* 1. who is going */}
      <View style={s.modeRow}>
        {([
          { key: 'solo', icon: '🧍', title: 'Solo', sub: 'Just me' },
          { key: 'group', icon: '👥', title: 'Group', sub: 'With my group' },
        ] as const).map((m) => {
          const on = mode === m.key;
          return (
            <Pressable key={m.key} style={[s.mode, on && s.modeOn]} onPress={() => setMode(m.key)} accessibilityState={{ selected: on }}>
              <Text style={s.modeIcon}>{m.icon}</Text>
              <Text style={[s.modeTitle, on && { color: '#fff' }]}>{m.title}</Text>
              <Text style={[s.modeSub, on && { color: '#ccfbf1' }]}>{m.sub}</Text>
            </Pressable>
          );
        })}
      </View>

      {/* group picker */}
      {mode === 'group' && (
        <>
          <Step n={2} text="Which group?" />
          {groups.length === 0 ? (
            <View style={s.emptyGroup}>
              <Text style={s.emptyText}>You do not own a group yet.</Text>
              <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
                <Pressable style={s.smallBtn} onPress={() => router.push('/groups/new' as any)}>
                  <Text style={s.smallBtnText}>+ Create group</Text>
                </Pressable>
                <Pressable style={[s.smallBtn, s.smallGhost]} onPress={() => router.push('/groups?tab=discover' as any)}>
                  <Text style={[s.smallBtnText, { color: TEAL }]}>Find a group</Text>
                </Pressable>
              </View>
            </View>
          ) : (
            <View style={{ gap: 8 }}>
              {groups.map((g) => {
                const on = g.id === groupId;
                const ready = g.acceptedCount >= 2;
                return (
                  <Pressable key={g.id} style={[s.groupRow, on && s.groupRowOn]} onPress={() => setGroupId(g.id)}>
                    <View style={[s.radio, on && s.radioOn]}>{on && <View style={s.radioDot} />}</View>
                    <View style={{ flex: 1 }}>
                      <Text style={s.groupName}>{g.name}</Text>
                      <Text style={[s.groupMeta, !ready && { color: '#b45309' }]}>
                        {g.acceptedCount} members{ready ? '' : ' · needs 2'}
                      </Text>
                    </View>
                  </Pressable>
                );
              })}
            </View>
          )}
        </>
      )}

      {/* city */}
      <Step n={mode === 'group' ? 3 : 2} text="Where?" />
      <View style={s.cities}>
        {regions.map((r) => {
          const on = region === r.slug;
          const img = cityImage(r.slug);
          const body = (
            <View style={[s.cityShade, on && { backgroundColor: 'rgba(15,118,110,0.55)' }]}>
              {on && <View style={s.check}><Text style={s.checkText}>✓</Text></View>}
              <Text style={s.cityName}>{r.name ?? r.slug}</Text>
            </View>
          );
          return (
            <Pressable key={r._id} style={[s.city, on && s.cityOn]} onPress={() => setRegion(r.slug)} accessibilityState={{ selected: on }}>
              {img ? (
                <ImageBackground resizeMode="cover" source={img} style={s.cityImg} imageStyle={{ width: '100%', height: '100%' }}>{body}</ImageBackground>
              ) : (
                <View style={[s.cityImg, { backgroundColor: on ? TEAL : '#475569' }]}>{body}</View>
              )}
            </Pressable>
          );
        })}
        {regions.length === 0 && <Text style={s.muted}>No cities are available yet.</Text>}
      </View>

      {/* dates */}
      <Step n={mode === 'group' ? 4 : 3} text="When?" />
      <View style={s.dates}>
        <DateField label="Start" value={start} min={today} onChange={onStart} />
        <DateField label="End" value={end} min={start} max={addDaysISO(start, MAX_DAYS - 1)} onChange={setEnd} />
      </View>
      <View style={[s.daysPill, problem && { backgroundColor: '#fef2f2' }]}>
        <Text style={[s.daysText, problem && { color: '#b91c1c' }]}>
          {problem ?? `${days} day${days === 1 ? '' : 's'} · ${formatDay(start)} – ${formatDay(end)}`}
        </Text>
      </View>

      {/* what the plan is based on */}
      <View style={s.basis}>
        <Text style={s.basisTitle}>{mode === 'solo' ? 'Based on your interests' : 'Based on everyone in the group'}</Text>
        {mode === 'solo' ? (
          <View style={s.chips}>
            {(user?.interests ?? []).map((k) => (
              <Text key={k} style={s.chip}>{categoryLabel(k)}</Text>
            ))}
            <Text style={[s.chip, s.paceChip]}>⏱ {user?.pace ?? '-'}</Text>
          </View>
        ) : (
          <Text style={s.basisText}>Places everyone likes come first. Then each member gets a turn, so the plan stays fair.</Text>
        )}
      </View>

      {error && <Text style={s.error}>{error}</Text>}
      {groupProblem && mode === 'group' && groups.length > 0 && <Text style={s.hint}>{groupProblem}</Text>}

      <Pressable style={[s.cta, blocked && { opacity: 0.55 }]} onPress={generate} disabled={blocked}>
        {busy ? (
          <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
            <ActivityIndicator color="#fff" />
            <Text style={s.ctaText}>Building your trip…</Text>
          </View>
        ) : (
          <Text style={s.ctaText}>{mode === 'solo' ? 'Create my trip' : 'Create group trip'}</Text>
        )}
      </Pressable>
    </ScrollView>
  );
}

function Step({ n, text }: { n: number; text: string }) {
  return (
    <View style={s.step}>
      <View style={s.stepNum}><Text style={s.stepNumText}>{n}</Text></View>
      <Text style={s.stepText}>{text}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  container: { padding: 20, paddingTop: 48, paddingBottom: 48, width: '100%', maxWidth: 720, alignSelf: 'center' },
  back: { width: 38, height: 38, borderRadius: 19, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: '#e7e5e4' },
  backText: { fontSize: 18, fontWeight: '700', color: '#0f172a' },
  title: { fontSize: 28, fontWeight: '800', color: '#0f172a', marginTop: 14, marginBottom: 14 },
  muted: { color: '#64748b' },

  modeRow: { flexDirection: 'row', gap: 10 },
  mode: { flex: 1, backgroundColor: '#fff', borderRadius: 18, padding: 14, borderWidth: 2, borderColor: '#e7e5e4' },
  modeOn: { backgroundColor: TEAL, borderColor: TEAL },
  modeIcon: { fontSize: 24 },
  modeTitle: { fontSize: 17, fontWeight: '800', color: '#0f172a', marginTop: 6 },
  modeSub: { fontSize: 12.5, color: '#64748b', marginTop: 2 },

  step: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 22, marginBottom: 10 },
  stepNum: { width: 22, height: 22, borderRadius: 11, backgroundColor: '#0f172a', alignItems: 'center', justifyContent: 'center' },
  stepNumText: { color: '#fff', fontWeight: '800', fontSize: 12 },
  stepText: { fontSize: 16, fontWeight: '800', color: '#0f172a' },

  emptyGroup: { backgroundColor: '#fff', borderRadius: 16, padding: 14, borderWidth: 1, borderColor: '#e7e5e4', borderStyle: 'dashed' },
  emptyText: { color: '#475569', fontWeight: '600' },
  smallBtn: { backgroundColor: TEAL, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 8 },
  smallGhost: { backgroundColor: '#f0fdfa', borderWidth: 1, borderColor: '#99f6e4' },
  smallBtnText: { color: '#fff', fontWeight: '800', fontSize: 13 },
  groupRow: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: '#fff', borderRadius: 14, padding: 12, borderWidth: 2, borderColor: '#e7e5e4' },
  groupRowOn: { borderColor: TEAL, backgroundColor: '#f0fdfa' },
  radio: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: '#cbd5e1', alignItems: 'center', justifyContent: 'center' },
  radioOn: { borderColor: TEAL },
  radioDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: TEAL },
  groupName: { fontWeight: '800', color: '#0f172a', fontSize: 15 },
  groupMeta: { color: '#64748b', fontSize: 12.5, marginTop: 2 },

  cities: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  city: { flexGrow: 1, flexBasis: 140, borderRadius: 18, overflow: 'hidden', borderWidth: 3, borderColor: 'transparent' },
  cityOn: { borderColor: TEAL },
  cityImg: { height: 100 },
  cityShade: { flex: 1, justifyContent: 'flex-end', padding: 10, backgroundColor: 'rgba(15,23,42,0.35)' },
  check: { position: 'absolute', top: 8, right: 8, width: 22, height: 22, borderRadius: 11, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' },
  checkText: { color: TEAL, fontWeight: '900', fontSize: 13 },
  cityName: { color: '#fff', fontWeight: '800', fontSize: 16 },

  dates: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  daysPill: { alignSelf: 'flex-start', backgroundColor: '#ccfbf1', borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6, marginTop: 10 },
  daysText: { color: '#115e59', fontWeight: '700', fontSize: 13 },

  basis: { backgroundColor: '#fff', borderRadius: 16, padding: 14, marginTop: 22, borderWidth: 1, borderColor: '#e7e5e4' },
  basisTitle: { fontWeight: '800', color: '#0f172a' },
  basisText: { color: '#475569', marginTop: 6, lineHeight: 20 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 8 },
  chip: { backgroundColor: '#f1f5f9', color: '#334155', fontWeight: '600', fontSize: 12.5, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4, overflow: 'hidden' },
  paceChip: { backgroundColor: '#0f172a', color: '#fff' },

  error: { color: '#b91c1c', marginTop: 12 },
  hint: { color: '#b45309', marginTop: 12, fontWeight: '600' },
  cta: { backgroundColor: TEAL, borderRadius: 16, paddingVertical: 16, alignItems: 'center', marginTop: 22 },
  ctaText: { color: '#fff', fontWeight: '800', fontSize: 16 },
});