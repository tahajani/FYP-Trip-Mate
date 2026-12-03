import { useCallback, useState } from 'react';
import { View, Text, Pressable, ScrollView, StyleSheet } from 'react-native';
import { Redirect, useFocusEffect, useRouter } from 'expo-router';
import { useAuth } from '../../context/AuthContext';
import { INTERESTS, PACES } from '../../constants/interests';
import TripsSection from '../../components/TripsSection';
import { DESTINATIONS, Destination } from '../../constants/destinations';
import { fetchDestinations, DestinationSummary } from '../../services/destinations';
import DestinationCard from '../../components/DestinationCard';
import HomeSuggestions from '../../components/HomeSuggestions';
import AssistantDock from '../../components/AssistantDock';
import { colors } from '../../components/auth-styles';

// A seeded city that has no hand-written card yet still gets a simple one.
const genericDestination = (d: DestinationSummary): Destination => ({
  slug: d.slug, name: d.name, region: 'Pakistan', emoji: '📍', color: '#475569',
  blurb: `${d.usable} places from OpenStreetMap, ranked for your interests.`, highlights: [], tags: [],
});

export default function Home() {
  const { user, logout } = useAuth();
  const router = useRouter();
  const [live, setLive] = useState<Record<string, DestinationSummary>>({});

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

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScrollView style={s.screen} contentContainerStyle={s.content}>
        <View style={s.header}>
          <View style={s.brandRow}>
            <View style={s.logo}><Text style={{ fontSize: 18 }}>🧭</Text></View>
            <Text style={s.brand}>TripMate</Text>
          </View>
                    <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <Pressable onPress={() => router.push('/profile/me' as any)} style={s.signOut}>
              <Text style={[s.signOutText, { color: colors.primary }]}>My profile</Text>
            </Pressable>
            <Pressable onPress={logout} style={s.signOut}>
              <Text style={s.signOutText}>Sign out</Text>
            </Pressable>
          </View>
        </View>

        <View style={s.banner}>
          <Text style={s.hello}>Hi {firstName} 👋</Text>
          <Text style={s.helloSub}>Where to next? Here is what we know about your travel style.</Text>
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
              <Text style={[s.chipText, { color: '#fff' }]}>⏱ {paceLabel} pace</Text>
            </View>
          </View>
          <Pressable onPress={() => router.push('/onboarding')}>
            <Text style={s.editLink}>Edit preferences</Text>
          </Pressable>
        </View>

        <View style={s.sectionHead}>
          <Text style={s.sectionTitle}>Popular Destinations</Text>
          <Text style={s.sectionSub}>Sorted by how many places match your interests</Text>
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

        <HomeSuggestions />

        <View style={s.tripsHead}>
          <View style={{ flex: 1 }}>
            <Text style={s.sectionTitle}>Your Trips</Text>
            <Text style={s.sectionSub}>Plan and manage your itineraries</Text>
          </View>
          <Pressable onPress={() => router.push('/groups' as any)}><Text style={s.link}>Groups</Text></Pressable>
          <Pressable onPress={() => router.push('/plan-trip' as any)}><Text style={s.link}>Plan a trip</Text></Pressable>
        </View>
        <TripsSection />
      </ScrollView>

      <AssistantDock />
    </View>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { paddingBottom: 96, width: '100%', maxWidth: 900, alignSelf: 'center' },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 20, paddingTop: 52, paddingBottom: 12 },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  logo: { width: 36, height: 36, borderRadius: 12, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  brand: { fontSize: 20, fontWeight: '800', color: colors.text },
  signOut: { paddingVertical: 6, paddingHorizontal: 10 },
  signOutText: { color: colors.muted, fontWeight: '600' },
  banner: { marginHorizontal: 20, marginTop: 8, padding: 18, borderRadius: 20, backgroundColor: '#eff6ff', borderWidth: 1, borderColor: '#bfdbfe', gap: 8 },
  hello: { fontSize: 22, fontWeight: '800', color: colors.text },
  helloSub: { color: colors.muted, fontSize: 14 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 },
  chip: { backgroundColor: '#fff', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999, borderWidth: 1, borderColor: '#bfdbfe' },
  paceChip: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { fontSize: 12, fontWeight: '600', color: colors.text },
  editLink: { color: colors.primary, fontWeight: '700', marginTop: 4 },
  sectionHead: { paddingHorizontal: 20, marginTop: 28, marginBottom: 12 },
  sectionTitle: { fontSize: 22, fontWeight: '800', color: colors.text },
  sectionSub: { color: colors.muted, fontSize: 13, marginTop: 2 },
  carousel: { paddingHorizontal: 20, gap: 16 },
  tripsHead: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, marginTop: 36, gap: 14 },
  link: { color: colors.primary, fontWeight: '700' },
});