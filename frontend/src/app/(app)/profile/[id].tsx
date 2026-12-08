// Profile of one traveller (id = user id, or "me").
// My own profile: interests, pace, numbers, my trip history and my groups.
// Someone else's: interests, pace, numbers and how well they match me (same score as the companion suggestions).
import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { INTERESTS, PACES } from '../../../constants/interests';
import { colors } from '../../../components/auth-styles';
import { errMsg } from '../../../components/ui';
import { fetchProfile, Profile, ProfileTrip } from '../../../services/profile';

const interest = (k: string) => INTERESTS.find((i) => i.key === k);
const city = (s?: string | null) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : 'Trip');
const since = (iso: string) => new Date(iso).toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
const initials = (name: string) => name.split(' ').filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('');

export default function ProfileScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const [p, setP] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useFocusEffect(useCallback(() => {
    let alive = true;
    fetchProfile(String(id))
      .then((d) => { if (alive) { setP(d); setError(null); } })
      .catch((e) => { if (alive) setError(errMsg(e, 'Could not load the profile')); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [id]));

  const openTrip = (t: ProfileTrip) =>
    router.push((t.type === 'group' && t.groupId ? `/group-itinerary/${t.groupId}?itineraryId=${t.id}` : `/itinerary/${t.id}`) as any);

  if (loading) return <ActivityIndicator style={{ marginTop: 80 }} />;
  if (!p) {
    return (
      <View style={s.container}>
        <Pressable onPress={() => router.back()}><Text style={s.link}>← Back</Text></Pressable>
        <Text style={s.error}>{error ?? 'Profile not found'}</Text>
      </View>
    );
  }

  const pace = PACES.find((x) => x.key === p.pace)?.label ?? p.pace;

  return (
    <ScrollView contentContainerStyle={s.container}>
      <Pressable onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}>
        <Text style={s.link}>← Back</Text>
      </Pressable>

      {/* header */}
      <View style={s.header}>
        <View style={s.avatar}><Text style={s.avatarText}>{initials(p.name)}</Text></View>
        <View style={{ flex: 1 }}>
          <Text style={s.name}>{p.name}{p.isMe ? ' (you)' : ''}</Text>
          <Text style={s.muted}>Member since {since(p.memberSince)} · {pace} pace</Text>
          {p.isMe && p.email && <Text style={s.muted}>{p.email}</Text>}
        </View>
      </View>

      {/* match with me (someone else's profile) */}
      {!p.isMe && p.match && (
        <View style={[s.card, p.match.isCompanion ? s.matchGood : null]}>
          <Text style={s.cardTitle}>{Math.round(p.match.score * 100)}% match with you</Text>
          <Text style={s.muted}>
            {p.match.sharedInterests.length
              ? `You both like ${p.match.sharedInterests.map((k) => interest(k)?.label ?? k).join(', ')}.`
              : 'You have no interests in common.'}
            {p.match.isCompanion ? ' A good travel companion for you.' : ' Below the 60% companion threshold.'}
          </Text>
          {!!p.sharedGroups && <Text style={s.muted}>You are together in {p.sharedGroups} group{p.sharedGroups === 1 ? '' : 's'}.</Text>}
        </View>
      )}

      {/* numbers */}
      <View style={s.stats}>
        {[
          ['Solo trips', p.stats.soloTrips], ['Group trips', p.stats.groupTrips],
          ['Groups', p.stats.groups], ['Cities', p.stats.citiesVisited],
        ].map(([label, n]) => (
          <View key={String(label)} style={s.stat}>
            <Text style={s.statNum}>{n}</Text>
            <Text style={s.statLabel}>{label}</Text>
          </View>
        ))}
      </View>

      {/* interests */}
      <Text style={s.h2}>Interests</Text>
      <View style={s.chips}>
        {p.interests.length === 0 && <Text style={s.muted}>No interests chosen yet.</Text>}
        {p.interests.map((k) => (
          <View key={k} style={s.chip}><Text style={s.chipText}>{interest(k)?.icon} {interest(k)?.label ?? k}</Text></View>
        ))}
      </View>
      {p.isMe && (
        <Pressable onPress={() => router.push('/onboarding')}><Text style={[s.link, { marginTop: 8 }]}>Edit interests and pace</Text></Pressable>
      )}

      {/* my history */}
      {p.isMe && (
        <>
          <Text style={s.h2}>Trip history</Text>
          {(p.trips ?? []).length === 0 && <Text style={s.muted}>No trips yet. Plan one from the home screen.</Text>}
          {(p.trips ?? []).map((t) => (
            <Pressable key={t.id} style={s.card} onPress={() => openTrip(t)}>
              <View style={s.row}>
                <Text style={[s.cardTitle, { flex: 1 }]}>{city(t.regionSlug)}</Text>
                <Text style={[s.badge, t.type === 'group' ? s.badgeGroup : null]}>{t.type === 'group' ? 'Group' : 'Solo'}</Text>
              </View>
              <Text style={s.muted}>
                {t.startDate && t.endDate ? `${t.startDate} to ${t.endDate}` : `${t.dayCount} days`} · {t.placeCount} places
                {t.groupName ? ` · ${t.groupName}` : ''}
              </Text>
            </Pressable>
          ))}

          <Text style={s.h2}>My groups</Text>
          {(p.groups ?? []).length === 0 && <Text style={s.muted}>You are not in a group yet.</Text>}
          {(p.groups ?? []).map((g) => (
            <Pressable key={g.id} style={s.card} onPress={() => router.push(`/groups/${g.id}` as any)}>
              <View style={s.row}>
                <Text style={[s.cardTitle, { flex: 1 }]}>{g.name}</Text>
                {g.isOwner && <Text style={s.badge}>Owner</Text>}
              </View>
              <Text style={s.muted}>{g.members} member{g.members === 1 ? '' : 's'}{g.regionSlug ? ` · ${city(g.regionSlug)}` : ''}</Text>
            </Pressable>
          ))}
        </>
      )}
    </ScrollView>
  );
}

const s = StyleSheet.create({
  container: { padding: 20, paddingTop: 48, paddingBottom: 60, backgroundColor: colors.bg, width: '100%', maxWidth: 900, alignSelf: 'center' },
  link: { color: colors.primary, fontWeight: '700' },
  error: { color: colors.error, marginTop: 12 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 14, marginTop: 14 },
  avatar: { width: 64, height: 64, borderRadius: 32, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: '#fff', fontSize: 22, fontWeight: '800' },
  name: { fontSize: 24, fontWeight: '800', color: colors.text },
  muted: { color: colors.muted, fontSize: 13, marginTop: 2 },
  card: { backgroundColor: '#fff', borderRadius: 16, borderWidth: 1, borderColor: colors.border, padding: 14, marginTop: 10 },
  matchGood: { borderColor: '#86efac', backgroundColor: '#f0fdf4' },
  cardTitle: { fontSize: 16, fontWeight: '700', color: colors.text },
  stats: { flexDirection: 'row', gap: 8, marginTop: 14 },
  stat: { flex: 1, backgroundColor: '#fff', borderRadius: 14, borderWidth: 1, borderColor: colors.border, paddingVertical: 12, alignItems: 'center' },
  statNum: { fontSize: 20, fontWeight: '800', color: colors.text },
  statLabel: { fontSize: 11, color: colors.muted },
  h2: { fontSize: 18, fontWeight: '800', color: colors.text, marginTop: 22 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 },
  chip: { backgroundColor: '#f0fdfa', borderWidth: 1, borderColor: '#99f6e4', borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5 },
  chipText: { fontSize: 12, fontWeight: '600', color: colors.text },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  badge: { fontSize: 11, fontWeight: '700', color: '#475569', backgroundColor: '#e2e8f0', borderRadius: 8, paddingHorizontal: 8, paddingVertical: 2, overflow: 'hidden' },
  badgeGroup: { color: '#115e59', backgroundColor: '#ccfbf1' },
});
