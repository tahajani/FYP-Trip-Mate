// All trips of one group (id = group id), newest first.
// One trip only: it opens straight away. Several: a list with View for everyone and Edit / Regenerate / Delete for the owner.
import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { confirmAction, errMsg, ui } from '../../../components/ui';
import {
  deleteGroupTrip, fetchGroupTrips, GroupTripList, GroupTripSummary, groupTripPath, regenerateGroupTrip, regionName,
} from '../../../services/groupTrips';

const pct = (x: number | null) => (x == null ? '-' : `${Math.round(x * 100)}%`);
const created = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });

export default function GroupTripsScreen() {
  const { id, list } = useLocalSearchParams<{ id: string; list?: string }>();
  const router = useRouter();
  const [data, setData] = useState<GroupTripList | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
    const [refreshing, setRefreshing] = useState(false);
  // ?list=1 keeps the list even when there is one trip (used by "All trips" on the trip screen)
  const load = useCallback(async (allowJump: boolean) => {
    setError(null);
    try {
      const d = await fetchGroupTrips(String(id));
      if (allowJump && list !== '1' && d.trips.length === 1) {
        router.replace(groupTripPath(String(id), d.trips[0].id) as any);
        return;
      }
      setData(d);
    } catch (e) {
      setError(errMsg(e, 'Could not load the group trips'));
    } finally {
      setLoading(false);
    }
  }, [id, list, router]);

  useFocusEffect(useCallback(() => { load(true); }, [load]));
    // pull down to refresh the list (stays on the list, no jump to a single trip)
  const onRefresh = async () => {
    setRefreshing(true);
    await load(false);
    setRefreshing(false);
  };

  const regenerate = (t: GroupTripSummary) =>
    confirmAction('Regenerate trip', `Build the ${regionName(t.regionSlug)} trip again with the current members? Manual edits will be lost.`, async () => {
      setBusyId(t.id);
      setNotice(null);
      try {
        await regenerateGroupTrip(String(id), t.id);
        setNotice(`${regionName(t.regionSlug)} trip regenerated.`);
        await load(false);
      } catch (e) {
        setError(errMsg(e, 'Could not regenerate the trip'));
      } finally {
        setBusyId(null);
      }
    });

  const remove = (t: GroupTripSummary) =>
    confirmAction('Delete trip', `Delete the ${regionName(t.regionSlug)} trip for everyone in the group?`, async () => {
      setBusyId(t.id);
      setNotice(null);
      try {
        await deleteGroupTrip(String(id), t.id);
        setNotice('Trip deleted.');
        await load(false);
      } catch (e) {
        setError(errMsg(e, 'Could not delete the trip'));
      } finally {
        setBusyId(null);
      }
    });

  if (loading) return <ActivityIndicator style={{ marginTop: 80 }} />;

  const trips = data?.trips ?? [];
  const isOwner = Boolean(data?.isOwner);

  return (
        <ScrollView
      contentContainerStyle={s.container}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={["#0f766e"]} tintColor="#0f766e" />}
    >
      <Pressable onPress={() => (router.canGoBack() ? router.back() : router.replace(`/groups/${id}` as any))}>
        <Text style={ui.link}>← Back</Text>
      </Pressable>
      <Text style={ui.title}>Group trips</Text>
      <Text style={ui.muted}>
        {trips.length === 0 ? 'No trips yet.' : `${trips.length} trip${trips.length === 1 ? '' : 's'}, newest first.`}
      </Text>

      {error && <Text style={[ui.error, { marginTop: 10 }]}>{error}</Text>}
      {notice && <Text style={s.notice}>{notice}</Text>}

      {trips.length === 0 && (
        <View style={[ui.card, { marginTop: 16, alignItems: 'center' }]}>
          <Text style={{ fontSize: 36 }}>🗺️</Text>
          <Text style={ui.cardTitle}>No group trip yet</Text>
          <Text style={[ui.muted, { textAlign: 'center', marginTop: 4 }]}>
            {isOwner ? 'Generate one from the group page.' : 'The group owner can generate one from the group page.'}
          </Text>
          <Pressable style={[ui.btn, { marginTop: 12 }]} onPress={() => router.push(`/groups/${id}` as any)}>
            <Text style={ui.btnText}>Open group page</Text>
          </Pressable>
        </View>
      )}

      {trips.map((t) => {
        const busy = busyId === t.id;
        return (
          <View key={t.id} style={[ui.card, { marginTop: 12 }]}>
            <Pressable onPress={() => router.push(groupTripPath(String(id), t.id) as any)}>
              <View style={s.titleRow}>
                <Text style={ui.cardTitle}>{regionName(t.regionSlug)}</Text>
                {t.isLatest && <Text style={s.latest}>Latest</Text>}
              </View>
              <Text style={ui.muted}>
                {t.startDate && t.endDate ? `${t.startDate} to ${t.endDate}` : `${t.dayCount} days`} · {t.dayCount} day{t.dayCount === 1 ? '' : 's'}
              </Text>
              <Text style={ui.muted}>
                {t.placeCount} places · {t.consensusCount} everyone likes · least happy member {pct(t.lowestMemberScore)}
              </Text>
              <Text style={s.small}>Created {created(t.createdAt)}</Text>
            </Pressable>

            <View style={s.actions}>
              <Pressable style={s.action} onPress={() => router.push(groupTripPath(String(id), t.id) as any)}>
                <Text style={s.actionText}>View</Text>
              </Pressable>
              {isOwner && (
                <>
                                    <Pressable style={s.action} onPress={() => router.push(`/itinerary/${t.id}?edit=1` as any)} disabled={busy}>
                    <Text style={s.actionText}>Edit</Text>
                  </Pressable>
                  <Pressable style={s.action} onPress={() => regenerate(t)} disabled={busy}>
                    <Text style={s.actionText}>{busy ? 'Working…' : 'Regenerate'}</Text>
                  </Pressable>
                  <Pressable style={[s.action, s.danger]} onPress={() => remove(t)} disabled={busy}>
                    <Text style={[s.actionText, s.dangerText]}>Delete</Text>
                  </Pressable>
                </>
              )}
            </View>
          </View>
        );
      })}
    </ScrollView>
  );
}

const s = StyleSheet.create({
  container: { padding: 20, paddingTop: 48, paddingBottom: 60, backgroundColor: '#f8fafc', width: '100%', maxWidth: 900, alignSelf: 'center' },
  notice: { color: '#166534', backgroundColor: '#dcfce7', padding: 10, borderRadius: 10, marginTop: 10 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  latest: { fontSize: 11, fontWeight: '800', color: '#115e59', backgroundColor: '#ccfbf1', borderRadius: 8, paddingHorizontal: 8, paddingVertical: 2, overflow: 'hidden' },
  small: { color: '#94a3b8', fontSize: 12, marginTop: 4 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 },
  action: { borderWidth: 1, borderColor: '#cbd5e1', borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8, backgroundColor: '#fff' },
  actionText: { fontWeight: '700', color: '#0f172a', fontSize: 13 },
  danger: { borderColor: '#fecaca' },
  dangerText: { color: '#b91c1c' },
});
