// Destination screen: the city's OSM places ranked for the logged-in user.
// Filter by "For you" / "All" / one category, search by name, see the list or a map, then plan a trip there.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator, ImageBackground, Linking, Pressable, ScrollView, StyleSheet, Text, TextInput, View,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useAuth } from '../../../context/AuthContext';
import { DESTINATIONS } from '../../../constants/destinations';
import { INTERESTS } from '../../../constants/interests';
import { colors } from '../../../components/auth-styles';
import PlaceListItem from '../../../components/PlaceListItem';
import LeafletMap from '../../../components/LeafletMap';
import type { MapMarker } from '../../../components/leafletHtml';
import { fetchRegionPlaces, PlacesPage, RankedPlace } from '../../../services/destinations';

const PAGE = 20;
const MAP_PINS = 25;
const SEARCH_DELAY_MS = 400;

type Summary = NonNullable<PlacesPage['summary']>;

const errMsg = (e: any) => e?.response?.data?.message ?? e?.message ?? 'Something went wrong';
const osmLink = (p: RankedPlace) =>
  `https://www.openstreetmap.org/?mlat=${p.location.lat}&mlon=${p.location.lon}#map=17/${p.location.lat}/${p.location.lon}`;

export default function DestinationScreen() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const router = useRouter();
  const { user } = useAuth();
  const info = DESTINATIONS.find((d) => d.slug === slug);

  const [filter, setFilter] = useState('for_you');
  const [text, setText] = useState('');
  const [q, setQ] = useState('');
  const [view, setView] = useState<'list' | 'map'>('list');
  const [items, setItems] = useState<RankedPlace[]>([]);
  const [total, setTotal] = useState(0);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [cityName, setCityName] = useState(info?.name ?? String(slug));
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notSeeded, setNotSeeded] = useState(false);
  const request = useRef(0); // ignores answers of requests that were overtaken by a newer one

  // the search box waits a moment after the last key so every letter does not hit the server
  useEffect(() => {
    const t = setTimeout(() => setQ(text.trim()), SEARCH_DELAY_MS);
    return () => clearTimeout(t);
  }, [text]);

  const load = useCallback(async (offset: number) => {
    const id = ++request.current;
    offset === 0 ? setLoading(true) : setLoadingMore(true);
    setError(null);
    try {
      const page = await fetchRegionPlaces(String(slug), { filter, q, limit: PAGE, offset, summary: !summary });
      if (id !== request.current) return;
      setCityName(page.region.name || cityName);
      if (page.summary) {
        setSummary(page.summary);
        // nothing fits the user's interests here: show every place instead of an empty list
        if (filter === 'for_you' && page.summary.forYou === 0 && !q) { setFilter('all'); return; }
      }
      setTotal(page.total);
      setItems((prev) => (offset === 0 ? page.items : [...prev, ...page.items]));
    } catch (e: any) {
      if (id !== request.current) return;
      if (e?.response?.status === 409 || e?.response?.status === 404) setNotSeeded(true);
      else setError(errMsg(e));
    } finally {
      if (id === request.current) { setLoading(false); setLoadingMore(false); }
    }
  }, [slug, filter, q, summary, cityName]);

  useEffect(() => { load(0); }, [slug, filter, q]); // eslint-disable-line react-hooks/exhaustive-deps

  // chips: For you, All, then the user's own interests, then the other categories the city has
  const chips = useMemo(() => {
    if (!summary) return [];
    const mine = user?.interests ?? [];
    const cats = INTERESTS.filter((i) => (summary.categoryCounts[i.key] ?? 0) > 0)
      .sort((a, b) => Number(mine.includes(b.key)) - Number(mine.includes(a.key)));
    return [
      { key: 'for_you', label: '★ For you', count: summary.forYou },
      { key: 'all', label: 'All', count: summary.usable },
      ...cats.map((i) => ({ key: i.key as string, label: `${i.icon} ${i.label}`, count: summary.categoryCounts[i.key] })),
    ].filter((c) => c.key !== 'for_you' || c.count > 0);
  }, [summary, user?.interests]);

  const markers: MapMarker[] = useMemo(
    () => items.slice(0, MAP_PINS).map((p, i) => ({
      lat: p.location.lat, lon: p.location.lon, label: `${p.name} (${p.matchPct}% match)`,
      num: i + 1, color: p.matched.length ? colors.primary : '#64748b',
    })),
    [items]
  );

  const planHere = () => router.push({ pathname: '/plan-trip', params: { region: String(slug) } } as any);

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScrollView contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
        <Pressable onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} style={s.back}>
          <Text style={s.backText}>← Back</Text>
        </Pressable>

        {/* Hero */}
        {info?.image ? (
          <ImageBackground resizeMode="cover" source={info.image} style={s.heroPhoto} imageStyle={s.heroPhotoImg}>
            <View style={s.heroShade}>
              <Text style={s.heroRegion}>{info.region.toUpperCase()}</Text>
              <Text style={s.heroName}>{cityName}</Text>
              <Text style={s.heroBlurb}>{info.blurb}</Text>
            </View>
          </ImageBackground>
        ) : (
          <View style={[s.hero, { backgroundColor: info?.color ?? colors.primary }]}>
            <Text style={s.heroEmoji}>{info?.emoji ?? '📍'}</Text>
            {info && <Text style={s.heroRegion}>{info.region.toUpperCase()}</Text>}
            <Text style={s.heroName}>{cityName}</Text>
            {info && <Text style={s.heroBlurb}>{info.blurb}</Text>}
          </View>
        )}

        {/* Stats */}
        {summary && (
          <View style={s.stats}>
            <View style={s.stat}>
              <Text style={s.statNum}>{summary.forYou}</Text>
              <Text style={s.statLabel}>places fit your interests</Text>
            </View>
            <View style={s.stat}>
              <Text style={s.statNum}>{summary.usable}</Text>
              <Text style={s.statLabel}>places in total</Text>
            </View>
          </View>
        )}

        {notSeeded ? (
          <View style={s.notice}>
            <Text style={s.noticeTitle}>Places for {cityName} are not loaded yet</Text>
            <Text style={s.noticeText}>
              The team still has to import this city from OpenStreetMap.
              {info ? ` Well-known places: ${info.highlights.join(', ')}.` : ''}
            </Text>
          </View>
        ) : (
          <>
            {/* Search */}
            <View style={s.searchRow}>
              <TextInput
                value={text}
                onChangeText={setText}
                onSubmitEditing={() => setQ(text.trim())}
                placeholder={`Search places in ${cityName}`}
                placeholderTextColor={colors.muted}
                style={s.search}
                returnKeyType="search"
                maxLength={100}
              />
              {text.length > 0 && (
                <Pressable onPress={() => { setText(''); setQ(''); }} style={s.clear}>
                  <Text style={s.clearText}>✕</Text>
                </Pressable>
              )}
            </View>

            {/* Filters */}
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chips}>
              {chips.map((c) => (
                <Pressable key={c.key} onPress={() => setFilter(c.key)} style={[s.chip, filter === c.key && s.chipOn]}>
                  <Text style={[s.chipText, filter === c.key && s.chipTextOn]}>{c.label} · {c.count}</Text>
                </Pressable>
              ))}
            </ScrollView>

            {/* List / Map toggle */}
            <View style={s.toggleRow}>
              <Text style={s.resultCount}>
                {loading ? 'Loading…' : `${total} place${total === 1 ? '' : 's'}${q ? ` for "${q}"` : ''}`}
              </Text>
              <View style={s.toggle}>
                {(['list', 'map'] as const).map((v) => (
                  <Pressable key={v} onPress={() => setView(v)} style={[s.toggleBtn, view === v && s.toggleOn]}>
                    <Text style={[s.toggleText, view === v && s.toggleTextOn]}>{v === 'list' ? 'List' : 'Map'}</Text>
                  </Pressable>
                ))}
              </View>
            </View>

            {error && <Text style={s.error}>{error}</Text>}

            {loading ? (
              <ActivityIndicator style={{ marginTop: 32 }} />
            ) : items.length === 0 ? (
              <Text style={s.empty}>No places match. Try another filter or a shorter search.</Text>
            ) : view === 'map' ? (
              <View style={{ gap: 8 }}>
                {/* routes={[]} = pins only, no lines between them */}
                <LeafletMap markers={markers} routes={[]} height={420} />
                <Text style={s.mapNote}>
                  Showing the top {markers.length}. Blue pins fit your interests; tap a pin for its name.
                </Text>
              </View>
            ) : (
              <View style={{ gap: 10 }}>
                {items.map((p, i) => (
                  <PlaceListItem key={p.id} place={p} rank={i + 1} onPress={() => Linking.openURL(osmLink(p))} />
                ))}
                {items.length < total && (
                  <Pressable style={s.more} onPress={() => load(items.length)} disabled={loadingMore}>
                    {loadingMore ? <ActivityIndicator /> : <Text style={s.moreText}>Show more ({total - items.length} left)</Text>}
                  </Pressable>
                )}
              </View>
            )}
          </>
        )}
      </ScrollView>

      {/* Actions */}
      <View style={s.bar}>
        <Pressable style={s.secondary} onPress={() => router.push('/groups/new' as any)}>
          <Text style={s.secondaryText}>Plan with friends</Text>
        </Pressable>
        <Pressable style={[s.primary, notSeeded && s.disabled]} onPress={planHere} disabled={notSeeded}>
          <Text style={s.primaryText}>Plan a trip to {cityName}</Text>
        </Pressable>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  content: { padding: 20, paddingTop: 48, paddingBottom: 120, gap: 14, width: '100%', maxWidth: 900, alignSelf: 'center' },
  back: { alignSelf: 'flex-start', paddingVertical: 4 },
  backText: { color: colors.primary, fontWeight: '700' },

  hero: { borderRadius: 22, padding: 20, gap: 4, overflow: 'hidden' },
  heroPhoto: { height: 260, borderRadius: 24, overflow: 'hidden' },
  heroPhotoImg: { width: '100%', height: '100%' },
  heroShade: { flex: 1, justifyContent: 'flex-end', padding: 20, gap: 4, backgroundColor: 'rgba(15,23,42,0.45)' },
  heroEmoji: { position: 'absolute', right: 16, top: 10, fontSize: 64, opacity: 0.3 },
  heroRegion: { color: 'rgba(255,255,255,0.85)', fontSize: 11, fontWeight: '700', letterSpacing: 0.8 },
  heroName: { color: '#fff', fontSize: 30, fontWeight: '800' },
  heroBlurb: { color: 'rgba(255,255,255,0.92)', fontSize: 14, lineHeight: 20, marginTop: 4 },

  stats: { flexDirection: 'row', gap: 12 },
  stat: { flex: 1, backgroundColor: '#fff', borderRadius: 16, borderWidth: 1, borderColor: colors.border, padding: 14 },
  statNum: { fontSize: 24, fontWeight: '800', color: colors.text },
  statLabel: { fontSize: 12, color: colors.muted },

  searchRow: { flexDirection: 'row', alignItems: 'center' },
  search: {
    flex: 1, backgroundColor: '#fff', borderWidth: 1, borderColor: colors.border, borderRadius: 14,
    paddingHorizontal: 14, paddingVertical: 12, fontSize: 15, color: colors.text,
  },
  clear: { position: 'absolute', right: 10, padding: 6 },
  clearText: { color: colors.muted, fontSize: 16 },

  chips: { gap: 8, paddingVertical: 2 },
  chip: {
    paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999, backgroundColor: '#fff',
    borderWidth: 1, borderColor: colors.border,
  },
  chipOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { fontSize: 13, fontWeight: '600', color: colors.text },
  chipTextOn: { color: '#fff' },

  toggleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  resultCount: { color: colors.muted, fontSize: 13 },
  toggle: { flexDirection: 'row', backgroundColor: '#e2e8f0', borderRadius: 10, padding: 3 },
  toggleBtn: { paddingHorizontal: 14, paddingVertical: 6, borderRadius: 8 },
  toggleOn: { backgroundColor: '#fff' },
  toggleText: { fontSize: 13, fontWeight: '600', color: colors.muted },
  toggleTextOn: { color: colors.text },

  error: { color: colors.error, backgroundColor: colors.errorBg, padding: 10, borderRadius: 10 },
  empty: { color: colors.muted, textAlign: 'center', marginTop: 24 },
  mapNote: { color: colors.muted, fontSize: 12 },
  more: { padding: 14, alignItems: 'center', borderRadius: 14, borderWidth: 1, borderColor: colors.border, backgroundColor: '#fff' },
  moreText: { color: colors.primary, fontWeight: '700' },

  notice: { backgroundColor: '#fffbeb', borderColor: '#fde68a', borderWidth: 1, borderRadius: 16, padding: 16, gap: 6 },
  noticeTitle: { fontWeight: '800', color: colors.text },
  noticeText: { color: colors.muted, lineHeight: 20 },

  bar: {
    position: 'absolute', left: 0, right: 0, bottom: 0, flexDirection: 'row', gap: 10,
    padding: 14, paddingBottom: 22, backgroundColor: '#fff', borderTopWidth: 1, borderTopColor: colors.border,
  },
  primary: { flex: 2, backgroundColor: colors.primary, borderRadius: 14, paddingVertical: 14, alignItems: 'center' },
  primaryText: { color: '#fff', fontWeight: '800' },
  secondary: { flex: 1, borderRadius: 14, paddingVertical: 14, alignItems: 'center', borderWidth: 1, borderColor: colors.border },
  secondaryText: { color: colors.text, fontWeight: '700' },
  disabled: { opacity: 0.5 },
});
