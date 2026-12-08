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

const MAX_DAYS = 14; // same limit as the backend

export default function PlanTrip() {
  const router = useRouter();
  const { user } = useAuth();
    // ?region=lahore when coming from a destination screen: that city is pre-selected
  const { region: regionParam } = useLocalSearchParams<{ region?: string }>();
  const today = useMemo(() => todayLocalISO(), []);

  const [regions, setRegions] = useState<Region[]>([]);
  const [region, setRegion] = useState<string | null>(null);
  const [start, setStart] = useState(today);
  const [end, setEnd] = useState(addDaysISO(today, 1));
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      try {
        const { data } = await api.get('/places/regions');
        setRegions(data);
        const wanted = data.find((r: Region) => r.slug === regionParam);
        if (wanted) setRegion(wanted.slug);
        else if (data.length) setRegion(data[0].slug);
      } catch (e: any) {
        setError(e?.response?.data?.message ?? 'Could not load cities');
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  // The number of days comes from the two dates (both days included), there is no +/- counter.
  const days = daysInclusive(start, end);
  const problem =
    days < 1 ? 'The end date cannot be before the start date.'
    : days > MAX_DAYS ? `A trip can be at most ${MAX_DAYS} days (you chose ${days}).`
    : null;

  const onStart = (iso: string) => {
    setStart(iso);
    if (daysInclusive(iso, end) < 1) setEnd(iso); // end can never be before start
  };

  const generate = async () => {
    if (!region || problem) return;
    setBusy(true);
    setError(null);
    try {
      // takes a few seconds: candidates, OSRM road times, day grouping, sequencing
      const { data } = await api.post('/itineraries/solo', { regionSlug: region, startDate: start, endDate: end });
      router.replace({ pathname: '/itinerary/[id]', params: { id: data.itinerary._id } });
    } catch (e: any) {
      setError(e?.response?.data?.message ?? e?.message ?? 'Could not create the itinerary');
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <ActivityIndicator style={{ marginTop: 80 }} />;

  return (
    <ScrollView contentContainerStyle={s.container}>
      <Pressable onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}>
        <Text style={s.link}>← Back</Text>
      </Pressable>
      <Text style={s.title}>Plan a trip</Text>

      <Text style={s.label}>City</Text>
      <View style={s.cities}>
        {regions.map((r) => {
          const on = region === r.slug;
          const img = cityImage(r.slug);
          return (
            <Pressable key={r._id} style={[s.city, on && s.cityOn]} onPress={() => setRegion(r.slug)} accessibilityState={{ selected: on }}>
              {img ? (
                <ImageBackground resizeMode="cover" source={img} style={s.cityImg} imageStyle={{ width: '100%', height: '100%' }}>
                  <View style={[s.cityShade, on && { backgroundColor: 'rgba(15,118,110,0.55)' }]}>
                    <Text style={s.cityName}>{on ? '✓ ' : ''}{r.name ?? r.slug}</Text>
                  </View>
                </ImageBackground>
              ) : (
                <View style={[s.cityImg, s.cityShade, { backgroundColor: on ? '#0f766e' : '#475569' }]}>
                  <Text style={s.cityName}>{on ? '✓ ' : ''}{r.name ?? r.slug}</Text>
                </View>
              )}
            </Pressable>
          );
        })}
        {regions.length === 0 && <Text style={s.muted}>No cities are available yet.</Text>}
      </View>

      <Text style={s.label}>Dates</Text>
      <View style={s.dates}>
        <DateField label="Start" value={start} min={today} onChange={onStart} />
        <DateField label="End" value={end} min={start} max={addDaysISO(start, MAX_DAYS - 1)} onChange={setEnd} />
      </View>
      {problem ? (
        <Text style={s.error}>{problem}</Text>
      ) : (
        <Text style={s.summary}>
          {days} days: {formatDay(start)} – {formatDay(end)}
        </Text>
      )}

      <View style={s.card}>
        <Text style={s.label}>Your interests</Text>
        <Text style={s.muted}>
          {user?.interests?.length ? user.interests.map(categoryLabel).join(', ') : 'No interests yet'}
        </Text>
        <Text style={[s.muted, { marginTop: 4 }]}>Pace: {user?.pace ?? '-'}</Text>
      </View>

      {error && <Text style={s.error}>{error}</Text>}

      <Pressable
        style={[s.cta, (busy || !region || !!problem) && { opacity: 0.6 }]}
        onPress={generate}
        disabled={busy || !region || !!problem}
      >
        {busy ? (
          <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
            <ActivityIndicator color="#fff" />
            <Text style={s.ctaText}>Creating your itinerary...</Text>
          </View>
        ) : (
          <Text style={s.ctaText}>Create itinerary</Text>
        )}
      </Pressable>
    </ScrollView>
  );
}

const s = StyleSheet.create({
  container: { padding: 20, paddingTop: 48, backgroundColor: '#f7f6f2', flexGrow: 1, width: '100%', maxWidth: 720, alignSelf: 'center' },
  link: { color: '#0f766e', fontWeight: '600' },
  title: { fontSize: 26, fontWeight: '800', color: '#0f172a', marginTop: 12, marginBottom: 8 },
  label: { fontWeight: '700', color: '#0f172a', marginTop: 18, marginBottom: 8 },
  muted: { color: '#64748b' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  cities: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  city: { flexGrow: 1, flexBasis: 140, borderRadius: 18, overflow: 'hidden', borderWidth: 3, borderColor: 'transparent' },
  cityOn: { borderColor: '#0f766e' },
  cityImg: { height: 96, justifyContent: 'flex-end' },
  cityShade: { flex: 1, justifyContent: 'flex-end', padding: 10, backgroundColor: 'rgba(15,23,42,0.35)' },
  cityName: { color: '#fff', fontWeight: '800', fontSize: 16 },
  chip: { borderWidth: 1, borderColor: '#cbd5e1', borderRadius: 20, paddingHorizontal: 14, paddingVertical: 8, backgroundColor: '#fff' },
  chipOn: { backgroundColor: '#0f766e', borderColor: '#0f766e' },
  chipText: { color: '#0f172a', fontWeight: '600' },
  chipTextOn: { color: '#fff' },
  dates: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  summary: { color: '#0f172a', fontWeight: '600', marginTop: 10 },
  card: { backgroundColor: '#fff', borderRadius: 12, padding: 14, marginTop: 20, borderWidth: 1, borderColor: '#e2e8f0' },
  error: { color: '#b91c1c', marginTop: 12 },
  cta: { backgroundColor: '#0f766e', borderRadius: 12, paddingVertical: 16, alignItems: 'center', marginTop: 24 },
  ctaText: { color: '#fff', fontWeight: '800', fontSize: 16 },
});
