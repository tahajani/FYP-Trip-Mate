import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, Text, TextInput, View } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import GroupPolls from '../../../components/GroupPolls';
import api from '../../../services/api';
import { getAuthToken, userIdFromToken } from '../../../services/authToken';
import { confirmAction, errMsg, ui } from '../../../components/ui';
import SuggestedCompanions from '../../../components/SuggestedCompanions';
import { categoryLabel } from '../../../utils/labels';

type Member = {
  userId: string | { _id: string; name?: string; email?: string } | null; // populated or plain id
  status: 'pending' | 'accepted' | 'declined';
};
type Group = {
  _id: string; name: string; ownerId: string | { _id: string }; members: Member[]; maxMembers: number;
  regionSlug?: string; days?: number; latestItineraryId?: string | null;
  joinRequests?: { userId: { _id: string; name?: string; interests?: string[] } | null; createdAt?: string }[]; // owner only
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
  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState('');
    const [refreshing, setRefreshing] = useState(false);
  const [pollsKey, setPollsKey] = useState(0);

  const load = useCallback(async () => {
    try {
      setError(null);
      const t = await getAuthToken();
      setMyId(t ? userIdFromToken(t) : null);
      const { data } = await api.get(`/groups/${id}`);
      setGroup(data);
    } catch (e) {
      setError(errMsg(e, 'Could not load the group'));
    } finally {
      setLoading(false);
    }
  }, [id]);

  useFocusEffect(useCallback(() => { load(); }, [load]));
    // pull down to refresh: members, join requests and polls
  const onRefresh = async () => {
    setRefreshing(true);
    setPollsKey((k) => k + 1);
    await load();
    setRefreshing(false);
  };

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

  const answerRequest = (userId: string, decision: 'approve' | 'reject') =>
    act(() => api.post(`/groups/${id}/requests/${userId}/${decision}`), decision === 'approve' ? 'Member added.' : 'Request declined.');

  return (
        <ScrollView
      style={{ flex: 1, backgroundColor: '#f8fafc' }}
      contentContainerStyle={{ padding: 20, paddingTop: 48 }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={["#0f766e"]} tintColor="#0f766e" />}
    >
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

      {/* join requests from Discover (owner only) */}
      {isOwner && !!group.joinRequests?.length && (
        <>
          <Text style={ui.h2}>Want to join ({group.joinRequests.length})</Text>
          {group.joinRequests.map((r) => {
            const u = r.userId;
            if (!u) return null;
            return (
              <View key={u._id} style={[ui.card, { borderColor: '#fcd34d', backgroundColor: '#fffbeb' }]}>
                <Text style={ui.cardTitle}>{u.name ?? 'A traveller'}</Text>
                {!!u.interests?.length && (
                  <Text style={ui.muted} numberOfLines={2}>Likes {u.interests.slice(0, 4).map(categoryLabel).join(', ')}</Text>
                )}
                <View style={[ui.row, { marginTop: 10 }]}>
                  <Pressable
                    style={[ui.btn, { flex: 1 }, (busy || accepted.length >= group.maxMembers) && { opacity: 0.5 }]}
                    disabled={busy || accepted.length >= group.maxMembers}
                    onPress={() => answerRequest(u._id, 'approve')}
                  >
                    <Text style={ui.btnText}>Accept</Text>
                  </Pressable>
                  <Pressable style={[ui.btnGhost, { flex: 1 }]} disabled={busy} onPress={() => answerRequest(u._id, 'reject')}>
                    <Text style={ui.btnGhostText}>Decline</Text>
                  </Pressable>
                </View>
              </View>
            );
          })}
        </>
      )}

      {/* owner tools */}
      {isOwner && (
        <>
          <Text style={ui.h2}>Invite a friend</Text>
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
      <GroupPolls groupId={String(id)} refreshKey={pollsKey} />
      {group.latestItineraryId ? (
        <Pressable style={[ui.btn, { marginBottom: 10 }]} onPress={() => router.push(`/group-trips/${id}?list=1` as any)}>
          <Text style={ui.btnText}>View group trips</Text>
        </Pressable>
      ) : (
        <Text style={ui.muted}>No itinerary has been generated yet.</Text>
      )}

      {isOwner ? (
        <View style={{ marginTop: 8 }}>
          <Pressable
            style={[ui.btnGhost, !canGenerate && { opacity: 0.5 }]}
            disabled={!canGenerate}
            onPress={() => router.push(`/plan-trip?mode=group&groupId=${id}` as any)}
          >
            <Text style={ui.btnGhostText}>🗺️ Plan a group trip</Text>
          </Pressable>
          {!canGenerate && <Text style={[ui.muted, { marginTop: 6 }]}>At least 2 members are needed to plan a trip.</Text>}
        </View>
      ) : (
        <Text style={ui.muted}>Only the group owner can plan a trip.</Text>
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