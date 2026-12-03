import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import GroupPolls from '../../../components/GroupPolls';
import api from '../../../services/api';
import { getAuthToken, userIdFromToken } from '../../../services/authToken';
import { confirmAction, errMsg, ui } from '../../../components/ui';
import SuggestedCompanions from '../../../components/SuggestedCompanions';

type Member = {
  userId: string | { _id: string; name?: string; email?: string } | null; // populated or plain id
  status: 'pending' | 'accepted' | 'declined';
};
type Group = {
  _id: string; name: string; ownerId: string | { _id: string }; members: Member[]; maxMembers: number;
  inviteCode?: string; regionSlug?: string; days?: number; latestItineraryId?: string | null;
};

const uid = (x: any) => String(typeof x === 'object' && x ? x._id : x);
const label = (m: Member) =>
  m.userId && typeof m.userId === 'object'
    ? m.userId.name || m.userId.email || uid(m.userId).slice(-6)
    : m.userId
      ? String(m.userId).slice(-6)
      : 'Deleted user';

export default function GroupDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const [group, setGroup] = useState<Group | null>(null);
  const [myId, setMyId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [email, setEmail] = useState('');
  const [region, setRegion] = useState('');
  const [regions, setRegions] = useState<{ slug: string; name?: string }[]>([]);
  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState('');
  const [startDate, setStartDate] = useState(''); // YYYY-MM-DD
  const [endDate, setEndDate] = useState('');

  const load = useCallback(async () => {
    try {
      setError(null);
      const t = await getAuthToken();
      setMyId(t ? userIdFromToken(t) : null);
      const { data } = await api.get(`/groups/${id}`);
      setGroup(data);
      if (data.regionSlug) setRegion((cur) => cur || data.regionSlug);
    } catch (e) {
      setError(errMsg(e, 'Could not load the group'));
    } finally {
      setLoading(false);
    }
  }, [id]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  // cities that can be planned (seeded); the owner picks one for every new itinerary
  useEffect(() => {
    api.get('/places/regions')
      .then(({ data }) => {
        setRegions(data);
        setRegion((cur) => cur || data[0]?.slug || '');
      })
      .catch(() => {});
  }, []);

  // runs one action, then reloads the group
  const act = async (fn: () => Promise<any>, ok?: string) => {
    setBusy(true);
    setError(null);
    setInfo(null);
    try {
      await fn();
      if (ok) setInfo(ok);
      await load();
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <ActivityIndicator style={{ marginTop: 80 }} />;
  if (!group) {
    return (
      <View style={ui.container}>
        <Pressable onPress={() => router.back()}><Text style={ui.link}>← Back</Text></Pressable>
        <Text style={ui.error}>{error ?? 'Group not found'}</Text>
      </View>
    );
  }

  const me = group.members.find((m) => uid(m.userId) === myId);
  const isOwner = !!myId && uid(group.ownerId) === myId;
  const accepted = group.members.filter((m) => m.status === 'accepted');
  const pending = group.members.filter((m) => m.status === 'pending');
  const seatsUsed = accepted.length + pending.length;
  const canGenerate = isOwner && accepted.length >= 2;

  const leaveGroup = () =>
    confirmAction('Leave group', 'Do you really want to leave this group?', () =>
      act(async () => {
        await api.post(`/groups/${id}/leave`);
        router.replace('/groups');
      })
    );

  const saveName = () =>
    act(async () => {
      await api.patch(`/groups/${id}`, { name: nameDraft.trim() });
      setEditingName(false);
    }, 'Group name updated.');

  const removeMemberOf = (m: Member) => {
    const pendingInvite = m.status === 'pending';
    confirmAction(
      pendingInvite ? 'Cancel invite' : 'Remove member',
      pendingInvite ? `Cancel the invite for ${label(m)}?` : `Remove ${label(m)} from the group? They can be invited again later.`,
      () => act(() => api.post(`/groups/${id}/members/${uid(m.userId)}/remove`), pendingInvite ? 'Invite cancelled.' : 'Member removed.')
    );
  };

  const generate = () =>
    act(async () => {
      // the chosen city is sent every time, so each new itinerary can be for a different city
      const body: any = { startDate: startDate.trim(), endDate: endDate.trim(), regionSlug: region };
      const { data } = await api.post(`/groups/${id}/itinerary`, body);
      // open the trip that was just made; it is also added to the group's trip list
      router.push(`/group-itinerary/${id}?itineraryId=${data.itinerary._id}` as any);
    }, 'Group itinerary generated.');

  const cannotGenerate = !canGenerate || busy || !region || !startDate.trim() || !endDate.trim();

  return (
    <ScrollView style={{ flex: 1, backgroundColor: '#f8fafc' }} contentContainerStyle={{ padding: 20, paddingTop: 48 }}>
      <Pressable onPress={() => (router.canGoBack() ? router.back() : router.replace('/groups'))}>
        <Text style={ui.link}>← Back</Text>
      </Pressable>

      {/* group name (owner can edit) */}
      {editingName ? (
        <View style={{ marginBottom: 8 }}>
          <TextInput style={ui.input} value={nameDraft} onChangeText={setNameDraft} maxLength={60} placeholder="Group name" autoFocus />
          <View style={ui.row}>
            <Pressable style={[ui.btn, (!nameDraft.trim() || busy) && { opacity: 0.5 }]} disabled={!nameDraft.trim() || busy} onPress={saveName}>
              <Text style={ui.btnText}>Save</Text>
            </Pressable>
            <Pressable style={ui.btnGhost} onPress={() => setEditingName(false)}>
              <Text style={ui.btnGhostText}>Cancel</Text>
            </Pressable>
          </View>
        </View>
      ) : (
        <View style={[ui.row, { justifyContent: 'space-between' }]}>
          <Text style={[ui.title, { flex: 1 }]}>{group.name}</Text>
          {isOwner && (
            <Pressable onPress={() => { setNameDraft(group.name); setEditingName(true); }} hitSlop={8}>
              <Text style={ui.link}>Edit name</Text>
            </Pressable>
          )}
        </View>
      )}
      {error && <Text style={ui.error}>{error}</Text>}
      {info && <Text style={{ color: '#15803d', marginBottom: 8 }}>{info}</Text>}

      {/* pending invite for me */}
      {me?.status === 'pending' && (
        <View style={ui.card}>
          <Text style={ui.cardTitle}>You have been invited to this group</Text>
          <View style={[ui.row, { marginTop: 10 }]}>
            <Pressable style={[ui.btn, { flex: 1 }]} disabled={busy} onPress={() => act(() => api.post(`/groups/${id}/accept`))}>
              <Text style={ui.btnText}>Accept</Text>
            </Pressable>
            <Pressable style={[ui.btnDanger, { flex: 1 }]} disabled={busy} onPress={() => act(async () => { await api.post(`/groups/${id}/decline`); router.replace('/groups'); })}>
              <Text style={ui.btnDangerText}>Decline</Text>
            </Pressable>
          </View>
        </View>
      )}

      {/* members (owner can remove) */}
      <Text style={ui.h2}>Members ({accepted.length} / {group.maxMembers})</Text>
      {accepted.map((m) => {
        const isGroupOwner = uid(m.userId) === uid(group.ownerId);
        return (
          <View key={uid(m.userId)} style={[ui.card, ui.row, { justifyContent: 'space-between' }]}>
            <Text style={ui.cardTitle}>{label(m)}</Text>
            {isGroupOwner ? (
              <Text style={ui.badge}>Owner</Text>
            ) : isOwner ? (
              <Pressable onPress={() => removeMemberOf(m)} disabled={busy} hitSlop={8}>
                <Text style={{ color: '#b91c1c', fontWeight: '700' }}>Remove</Text>
              </Pressable>
            ) : null}
          </View>
        );
      })}
      {pending.length > 0 && (
        <>
          <Text style={ui.h2}>Pending invites</Text>
          {pending.map((m) => (
            <View key={uid(m.userId)} style={[ui.card, ui.row, { justifyContent: 'space-between' }]}>
              <Text style={ui.cardTitle}>{label(m)}</Text>
              {isOwner ? (
                <Pressable onPress={() => removeMemberOf(m)} disabled={busy} hitSlop={8}>
                  <Text style={{ color: '#b91c1c', fontWeight: '700' }}>Cancel invite</Text>
                </Pressable>
              ) : (
                <Text style={ui.badge}>Pending</Text>
              )}
            </View>
          ))}
        </>
      )}

      {/* owner tools */}
      {isOwner && (
        <>
          <Text style={ui.h2}>Invite a friend</Text>
          {group.inviteCode && (
            <Text style={ui.muted} selectable>
              Invite code: <Text style={{ fontWeight: '800', color: '#0f172a' }}>{group.inviteCode}</Text> (share it so friends can join directly)
            </Text>
          )}
          <View style={[ui.row, { marginTop: 8 }]}>
            <TextInput
              style={[ui.input, { flex: 1, marginBottom: 0 }]}
              value={email}
              onChangeText={setEmail}
              placeholder="Friend's email"
              autoCapitalize="none"
              keyboardType="email-address"
            />
            <Pressable
              style={[ui.btn, (!email.trim() || busy || seatsUsed >= group.maxMembers) && { opacity: 0.5 }]}
              disabled={!email.trim() || busy || seatsUsed >= group.maxMembers}
              onPress={() => act(async () => { await api.post(`/groups/${id}/invite`, { email: email.trim() }); setEmail(''); }, 'Invitation sent.')}
            >
              <Text style={ui.btnText}>Invite</Text>
            </Pressable>
          </View>
          {seatsUsed >= group.maxMembers && <Text style={ui.muted}>The group is full (pending invites hold a seat).</Text>}
          <SuggestedCompanions groupId={String(id)} disabled={seatsUsed >= group.maxMembers} onInvited={load} />
        </>
      )}

      {/* itineraries */}
      <Text style={ui.h2}>Group itinerary</Text>
      <GroupPolls groupId={String(id)} />
      {group.latestItineraryId ? (
        <Pressable style={[ui.btn, { marginBottom: 10 }]} onPress={() => router.push(`/group-trips/${id}?list=1` as any)}>
          <Text style={ui.btnText}>View group trips</Text>
        </Pressable>
      ) : (
        <Text style={ui.muted}>No itinerary has been generated yet.</Text>
      )}

      {isOwner ? (
        <View style={{ marginTop: 8 }}>
          <Text style={[ui.muted, { marginBottom: 6 }]}>City for the next itinerary (earlier trips keep their own city)</Text>
          <View style={[ui.row, { flexWrap: 'wrap', marginBottom: 10 }]}>
            {regions.map((r) => (
              <Pressable
                key={r.slug}
                onPress={() => setRegion(r.slug)}
                style={{
                  paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999, borderWidth: 1,
                  borderColor: region === r.slug ? '#2563eb' : '#cbd5e1', backgroundColor: region === r.slug ? '#2563eb' : '#fff',
                }}
              >
                <Text style={{ fontWeight: '600', color: region === r.slug ? '#fff' : '#0f172a' }}>{r.name ?? r.slug}</Text>
              </Pressable>
            ))}
            {regions.length === 0 && <Text style={ui.muted}>No city is loaded yet.</Text>}
          </View>
          <TextInput style={ui.input} value={startDate} onChangeText={setStartDate} placeholder="Start date YYYY-MM-DD" autoCapitalize="none" />
          <TextInput style={ui.input} value={endDate} onChangeText={setEndDate} placeholder="End date YYYY-MM-DD" autoCapitalize="none" />
          <Pressable style={[ui.btnGhost, cannotGenerate && { opacity: 0.5 }]} disabled={cannotGenerate} onPress={generate}>
            <Text style={ui.btnGhostText}>{busy ? 'Working...' : group.latestItineraryId ? 'Generate a new itinerary' : 'Generate itinerary'}</Text>
          </Pressable>
          {!canGenerate && <Text style={ui.muted}>At least 2 members must accept before an itinerary can be generated.</Text>}
        </View>
      ) : (
        <Text style={ui.muted}>Only the group owner can generate an itinerary.</Text>
      )}

      {/* chat + leave */}
      {me?.status === 'accepted' && (
        <>
          <Text style={ui.h2}>Chat</Text>
          <Pressable style={ui.btn} onPress={() => router.push(`/group-chat/${id}` as any)}>
            <Text style={ui.btnText}>Open group chat</Text>
          </Pressable>
          <Pressable style={[ui.btnGhost, { marginTop: 10 }]} onPress={() => router.push(`/assistant?groupId=${id}` as any)}>
            <Text style={ui.btnGhostText}>Ask the assistant about this trip</Text>
          </Pressable>
          <Pressable style={[ui.btnDanger, { marginTop: 24 }]} disabled={busy} onPress={leaveGroup}>
            <Text style={ui.btnDangerText}>Leave group</Text>
          </Pressable>
        </>
      )}
    </ScrollView>
  );
}