import { useCallback, useState } from 'react';
import { View, Text, Pressable, RefreshControl, ScrollView, StyleSheet } from 'react-native';
import { Redirect, useFocusEffect, useRouter } from 'expo-router';
import { useAuth } from '../../context/AuthContext';
import { INTERESTS, PACES } from '../../constants/interests';
import TripsSection from '../../components/TripsSection';
import { DESTINATIONS, Destination } from '../../constants/destinations';
import { fetchDestinations, DestinationSummary } from '../../services/destinations';
import DestinationCard from '../../components/DestinationCard';
import HomeSuggestions from '../../components/HomeSuggestions';
import AssistantDock from '../../components/AssistantDock';
import PhotoCarousel from '../../components/PhotoCarousel';
import { colors, shadow } from '../../components/auth-styles';

// A seeded city that has no hand-written card yet still gets a simple one.
const genericDestination = (d: DestinationSummary): Destination => ({
  slug: d.slug, name: d.name, region: 'Pakistan', emoji: '📍', color: '#475569',
  blurb: `${d.usable} places from OpenStreetMap, ranked for your interests.`, highlights: [], tags: [],
});

export default function Home() {
  const { user, logout } = useAuth();
  const router = useRouter();
  const [live, setLive] = useState<Record<string, DestinationSummary>>({});
    // pull down to refresh: city numbers are fetched again and the trips / suggestions lists reload
  const [refreshKey, setRefreshKey] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const onRefresh = async () => {
    setRefreshing(true);
    setRefreshKey((k) => k + 1);
    try {
      const rows = await fetchDestinations();
      setLive(Object.fromEntries(rows.map((r) => [r.slug, r])));
    } catch {
      // the cards still show without the live numbers
    } finally {
      setRefreshing(false);
    }
  };

  // real counts and top picks from the seeded OSM places; refreshed when the screen gets focus
  // (for example after the user edits their interests). The cards still show without them.
  useFocusEffect(
    useCallback(() => {
      let alive = true;
      fetchDestinations()
        .then((rows) => { if (alive) setLive(Object.fromEntries(rows.map((r) => [r.slug, r]))); })
        .catch(() => {});
      return () => { alive = false; };
    }, [user?.interests?.join(',')])
  );

  if (user && !user.interests?.length) return <Redirect href="/onboarding" />;
  if (!user) return null;

  const firstName = user.name.split(' ')[0];
  const paceLabel = PACES.find((p) => p.key === user.pace)?.label ?? user.pace;

  // Cities with the most places for this user come first; before the live numbers arrive, the tag match decides.
  const all = [
    ...DESTINATIONS,
    ...Object.values(live).filter((l) => !DESTINATIONS.some((d) => d.slug === l.slug)).map(genericDestination),
  ];
  const ranked = all
    .map((d) => ({ d, match: d.tags.filter((t) => user.interests.includes(t)).length, live: live[d.slug] }))
    .sort((a, b) => (b.live?.forYou ?? -1) - (a.live?.forYou ?? -1) || b.match - a.match);
  const heroCities = ranked.filter((r) => r.d.image);

  const actions = [
    { icon: '🗺️', label: 'Plan a trip', to: '/plan-trip' },
    { icon: '🧳', label: 'My trips', to: '/my-trips' },
    { icon: '👥', label: 'Groups', to: '/groups' },
    { icon: '👤', label: 'Profile', to: '/profile/me' },
    ...(user.role === 'admin' ? [{ icon: '🛡️', label: 'Admin', to: '/admin' }] : []),
  ];

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
            <ScrollView
        style={s.screen}
        contentContainerStyle={s.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={["#0f766e"]} tintColor="#0f766e" />}
      >
        {/* Photo hero: the city that fits this user best */}
                {/* Photo hero: a swipeable slider of the cities, best match for this user first */}
        <PhotoCarousel
          style={s.hero}
          height={360}
          dotsBottom={44}
          slides={heroCities.map(({ d, live: l }) => ({
            key: d.slug,
            image: d.image!,
            content: (
              <View style={s.slide}>
                {!!l?.forYou && (
                  <View style={s.forYouChip}>
                    <Text style={s.forYouText}>★ {l.forYou} places for you</Text>
                  </View>
                )}
                <Text style={s.cityName}>{d.name}</Text>
                <Text style={s.cityMeta}>{d.landmark ? `${d.landmark}  ·  ` : ''}{d.region}</Text>
                <Pressable
                  style={({ pressed }) => [s.heroCta, pressed && { opacity: 0.9 }]}
                  onPress={() => router.push(`/destination/${d.slug}` as any)}
                >
                  <Text style={s.heroCtaText}>Explore {d.name} ›</Text>
                </Pressable>
              </View>
            ),
          }))}
          overlay={
            <View pointerEvents="box-none" style={s.heroTop}>
              <View pointerEvents="box-none" style={s.topBar}>
                <View pointerEvents="none" style={s.brandRow}>
                  <View style={s.logo}><Text style={{ fontSize: 18 }}>🧭</Text></View>
                  <Text style={s.brand}>TripMate</Text>
                </View>
                <Pressable onPress={logout} style={s.signOut} accessibilityRole="button">
                  <Text style={s.signOutText}>Sign out</Text>
                </Pressable>
              </View>
              <View pointerEvents="none">
                <Text style={s.hello}>Hi {firstName} 👋</Text>
                <Text style={s.heroTitle}>Where to next?</Text>
              </View>
            </View>
          }
        />

        {/* Quick actions */}
        <View style={s.actions}>
          {actions.map((a) => (
            <Pressable
              key={a.to}
              style={({ pressed }) => [s.action, pressed && { transform: [{ scale: 0.97 }] }]}
              onPress={() => router.push(a.to as any)}
            >
              <View style={s.actionIcon}><Text style={{ fontSize: 22 }}>{a.icon}</Text></View>
              <Text style={s.actionText} numberOfLines={1}>{a.label}</Text>
            </Pressable>
          ))}
        </View>

        {/* Travel style */}
        <View style={s.styleCard}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <Text style={s.styleTitle}>Your travel style</Text>
            <Pressable onPress={() => router.push('/onboarding')} hitSlop={8}>
              <Text style={s.editLink}>Edit</Text>
            </Pressable>
          </View>
          <View style={s.chipRow}>
            {user.interests.map((key) => {
              const i = INTERESTS.find((x) => x.key === key);
              return i ? (
                <View key={key} style={s.chip}>
                  <Text style={s.chipText}>{i.icon} {i.label}</Text>
                </View>
              ) : null;
            })}
            <View style={[s.chip, s.paceChip]}>
              <Text style={[s.chipText, { color: '#fff' }]}>⏱ {paceLabel}</Text>
            </View>
          </View>
        </View>

        {/* Destinations */}
        <View style={s.sectionHead}>
          <Text style={s.sectionTitle}>Popular destinations</Text>
          <Text style={s.sectionSub}>Best matches for you first</Text>
        </View>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={s.carousel}
          snapToInterval={286}
          decelerationRate="fast"
        >
          {ranked.map(({ d, match, live: l }) => (
            <DestinationCard
              key={d.slug}
              destination={d}
              matchCount={match}
              live={l}
              onPress={() => router.push(`/destination/${d.slug}` as any)}
            />
          ))}
        </ScrollView>

        {/* Travel companions */}
        <HomeSuggestions key={`sug-${refreshKey}`} />

        {/* Your trips */}
        <View style={s.tripsHead}>
          <Text style={[s.sectionTitle, { flex: 1 }]}>Your trips</Text>
          <Pressable style={s.newTrip} onPress={() => router.push('/plan-trip' as any)}>
            <Text style={s.newTripText}>+ New trip</Text>
          </Pressable>
        </View>
        <View style={{ paddingHorizontal: 20 }}>
          <TripsSection key={`trips-${refreshKey}`} />
        </View>
      </ScrollView>

      {/* Floating assistant button (opens the side panel) */}
      <AssistantDock />
    </View>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { paddingBottom: 96, width: '100%', maxWidth: 900, alignSelf: 'center' },

    hero: { marginHorizontal: 12, marginTop: 12, borderRadius: 28 },
  heroTop: { padding: 20, paddingTop: 30 },
  topBar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  logo: { width: 36, height: 36, borderRadius: 12, backgroundColor: 'rgba(255,255,255,0.95)', alignItems: 'center', justifyContent: 'center' },
  brand: { fontSize: 20, fontWeight: '800', color: '#fff' },
  signOut: { paddingVertical: 6, paddingHorizontal: 12, borderRadius: 999, backgroundColor: 'rgba(255,255,255,0.18)' },
  signOutText: { color: '#fff', fontWeight: '700', fontSize: 13 },
  hello: { color: 'rgba(255,255,255,0.9)', fontSize: 16, fontWeight: '600', marginTop: 22 },
  heroTitle: { color: '#fff', fontSize: 32, fontWeight: '800', marginTop: 2 },
  slide: { flex: 1, justifyContent: 'flex-end', paddingHorizontal: 20, paddingBottom: 64 },
  forYouChip: { alignSelf: 'flex-start', backgroundColor: 'rgba(255,255,255,0.2)', borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4, marginBottom: 6 },
  forYouText: { color: '#fff', fontWeight: '700', fontSize: 12 },
  cityName: { color: '#fff', fontSize: 26, fontWeight: '800' },
  cityMeta: { color: 'rgba(255,255,255,0.85)', fontSize: 13, fontWeight: '600', marginTop: 2 },
  heroCta: { alignSelf: 'flex-start', backgroundColor: '#fff', borderRadius: 999, paddingHorizontal: 16, paddingVertical: 10, marginTop: 12 },
  heroCtaText: { color: colors.text, fontWeight: '800' },

  actions: { flexDirection: 'row', gap: 8, paddingHorizontal: 20, marginTop: -30 },
  action: {
    flex: 1, minWidth: 0, backgroundColor: '#fff', borderRadius: 18, paddingVertical: 12,
    alignItems: 'center', gap: 6, ...shadow,
  },
  actionIcon: { width: 40, height: 40, borderRadius: 13, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' },
  actionText: { fontSize: 11, fontWeight: '700', color: colors.text, textAlign: 'center' },

  styleCard: {
    marginHorizontal: 20, marginTop: 22, padding: 16, borderRadius: 20,
    backgroundColor: '#fff', borderWidth: 1, borderColor: colors.border, gap: 10,
  },
  styleTitle: { fontSize: 16, fontWeight: '800', color: colors.text },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    backgroundColor: colors.primarySoft, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999,
    borderWidth: 1, borderColor: colors.primaryBorder,
  },
  paceChip: { backgroundColor: colors.accent, borderColor: colors.accent },
  chipText: { fontSize: 12, fontWeight: '600', color: colors.text },
  editLink: { color: colors.primary, fontWeight: '700' },

  sectionHead: { paddingHorizontal: 20, marginTop: 28, marginBottom: 12 },
  sectionTitle: { fontSize: 22, fontWeight: '800', color: colors.text },
  sectionSub: { color: colors.muted, fontSize: 13, marginTop: 2 },
  carousel: { paddingHorizontal: 20, gap: 16, paddingBottom: 6 },

  tripsHead: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, marginTop: 32, marginBottom: 12 },
  newTrip: { backgroundColor: colors.primary, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 8 },
  newTripText: { color: '#fff', fontWeight: '800', fontSize: 13 },
});
