import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator, FlatList, KeyboardAvoidingView, Platform, Pressable, StyleSheet, Text, TextInput, View,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import api from '../../../services/api';
import { getSocket } from '../../../services/socket';
import { getAuthToken, userIdFromToken } from '../../../services/authToken';
import AssistantDock from '../../../components/AssistantDock';
import GroupPolls from '../../../components/GroupPolls';
import ChatNotice, { ChatNoticeData } from '../../../components/ChatNotice';

type Meta = { type: 'itinerary_created' | 'itinerary_regenerated' | 'itinerary_deleted' | 'poll_opened' | 'poll_closed'; pollId?: string | null; itineraryId?: string | null };
// kind 'system' = a poll or itinerary update posted by the server (no sender)
type Msg = { id: string; senderId: string | null; text: string; createdAt?: string; flagged?: boolean; kind?: 'user' | 'system'; meta?: Meta | null };
type Ack = { ok: boolean; code?: string; error?: string; label?: string; mutedUntil?: string; flagged?: boolean; online?: string[] };

const SYSTEM_ICON: Record<string, string> = {
  itinerary_created: '🗺️', itinerary_regenerated: '🔄', itinerary_deleted: '🗑️', poll_opened: '🗳️', poll_closed: '✅',
};
const FLAG_NOTICE_MS = 8000; // the "marked for review" notice hides itself after 8 seconds

export default function GroupChatScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();

  const [token, setToken] = useState<string | null>(null);
  const [messages, setMessages] = useState<Msg[]>([]);
  const [names, setNames] = useState<Record<string, string>>({});
  const [groupName, setGroupName] = useState('Group chat');
  const [text, setText] = useState('');
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<ChatNoticeData | null>(null);
  const [mutedUntil, setMutedUntil] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
    const [online, setOnline] = useState<string[]>([]); // user ids with this chat open right now
  const [pollKey, setPollKey] = useState(0); // bumped when a poll message arrives, so the polls reload
  const listRef = useRef<FlatList<Msg>>(null);

  // 1) token, chat history, group name and member names
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const t = await getAuthToken();
        if (!t) throw new Error('Login token not found');
        const { data } = await api.get(`/groups/${id}/messages?limit=50`);
        if (!alive) return;
        setToken(t);
        setMessages(data);
      } catch (e: any) {
        if (alive) setNotice({ kind: 'error', message: e?.response?.data?.message ?? e?.message ?? 'Could not load the chat.' });
      } finally {
        if (alive) setLoading(false);
      }
      // names are a nice-to-have: the chat still works if this call fails
      try {
        const { data: g } = await api.get(`/groups/${id}`);
        if (!alive) return;
        setGroupName(g.name || 'Group chat');
        const map: Record<string, string> = {};
        (g.members || []).forEach((m: any) => {
          const u = m.userId;
          if (u && typeof u === 'object') map[String(u._id)] = u.name || 'Member';
        });
        setNames(map);
      } catch {
        /* ignore */
      }
    })();
    return () => {
      alive = false;
    };
  }, [id]);

  // 2) live messages (join again after every reconnect, rooms are lost when the connection drops)
  useEffect(() => {
    if (!token || !id) return;
    const s = getSocket(token);
    const join = () =>
      s.emit('group:join', { groupId: id }, (r: Ack) => {
        if (!r?.ok) {
          setNotice(r?.code === 'not_member' ? { kind: 'not_member' } : { kind: 'error', message: r?.error ?? 'Could not join the group chat.' });
          return;
        }
        setNotice((n) => (n?.kind === 'connection' ? null : n)); // back online
        setOnline(r.online ?? []);
        if (r.mutedUntil) {
          setMutedUntil(r.mutedUntil);
          setNotice({ kind: 'muted', mutedUntil: r.mutedUntil });
        }
      });
        const onMsg = (m: Msg) => {
      setMessages((prev) => (prev.some((x) => x.id === m.id) ? prev : [...prev, m]));
      if (m.kind === 'system' && m.meta?.type?.startsWith('poll')) setPollKey((k) => k + 1);
    };
    const onPresence = (p: { groupId: string; online: string[] }) => { if (String(p.groupId) === String(id)) setOnline(p.online); };
    const onFail = () => setNotice({ kind: 'connection' });
    // an admin removed a flagged message, or deleted the whole group
    const onRemoved = (r: { id: string }) => setMessages((prev) => prev.filter((x) => x.id !== r.id));
    const onGroupDeleted = (r: { groupId: string }) => { if (String(r.groupId) === String(id)) router.replace('/groups' as any); };

    if (s.connected) join();
    s.on('connect', join);
    s.on('connect_error', onFail);
    s.on('group:message', onMsg);
    s.on('group:presence', onPresence);
    s.on('group:message:removed', onRemoved);
    s.on('group:deleted', onGroupDeleted);
    return () => {
      s.off('group:message:removed', onRemoved);
      s.off('group:deleted', onGroupDeleted);
      s.off('group:presence', onPresence);
      s.off('connect', join);
      s.off('connect_error', onFail);
      s.off('group:message', onMsg);
      s.emit('group:leave', { groupId: id });
    };
  }, [id, token]);

  // the mute ends on its own: unlock the input when the time has passed
  useEffect(() => {
    if (!mutedUntil) return;
    const ms = new Date(mutedUntil).getTime() - Date.now();
    const end = () => {
      setMutedUntil(null);
      setNotice((n) => (n?.kind === 'muted' || (n?.kind === 'blocked' && n.mutedUntil) ? null : n));
    };
    if (ms <= 0) { end(); return; }
    const t = setTimeout(end, ms);
    return () => clearTimeout(t);
  }, [mutedUntil]);

  // the "marked for review" notice is information only, so it hides itself
  useEffect(() => {
    if (notice?.kind !== 'flagged') return;
    const t = setTimeout(() => setNotice((n) => (n?.kind === 'flagged' ? null : n)), FLAG_NOTICE_MS);
    return () => clearTimeout(t);
  }, [notice]);

  const send = () => {
    const clean = text.trim();
    if (!clean || !token || sending || mutedUntil) return;
    setSending(true);
    getSocket(token).emit('group:message', { groupId: id, text: clean }, (r: Ack) => {
      setSending(false);
      if (r?.ok) {
        setText('');
        setNotice(r.flagged ? { kind: 'flagged', label: r.label } : null);
        return;
      }
      switch (r?.code) {
        case 'blocked': // the text stays in the box so the user can change it
          if (r.mutedUntil) setMutedUntil(r.mutedUntil);
          setNotice({ kind: 'blocked', label: r.label, mutedUntil: r.mutedUntil ?? null });
          break;
        case 'muted':
          if (r.mutedUntil) setMutedUntil(r.mutedUntil);
          setNotice({ kind: 'muted', mutedUntil: r.mutedUntil ?? new Date().toISOString() });
          break;
        case 'rate_limited':
          setNotice({ kind: 'rate_limited' });
          break;
        case 'too_long':
          setNotice({ kind: 'too_long' });
          break;
        case 'not_member':
          setNotice({ kind: 'not_member' });
          break;
        default:
          setNotice({ kind: 'error', message: r?.error ?? 'The message was not sent. Try again.' });
      }
    });
  };

  if (loading) return <ActivityIndicator style={{ marginTop: 80 }} />;
  const myId = token ? userIdFromToken(token) : null;

  return (
    <KeyboardAvoidingView style={s.container} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Pressable onPress={() => (router.canGoBack() ? router.back() : router.replace('/' as any))}>
        <Text style={s.link}>← Back</Text>
      </Pressable>

      <View style={s.headRow}>
        <Text style={s.title} numberOfLines={1}>{groupName}</Text>
        <Pressable style={s.pillGhost} onPress={() => router.push(`/group-trips/${id}` as any)}>
          <Text style={s.pillGhostText}>Trip</Text>
        </Pressable>
        <AssistantDock compact groupId={String(id)} />
      </View>
            <View style={s.presence}>
        <View style={[s.dot, online.length ? s.dotOn : null]} />
        <Text style={s.presenceText} numberOfLines={1}>
          {online.length === 0
            ? 'Nobody else is online'
            : `${online.length} online: ${online.map((u) => (u === myId ? 'You' : names[u] ?? 'Member')).join(', ')}`}
        </Text>
      </View>
      <GroupPolls groupId={String(id)} compact refreshKey={pollKey} />

      <FlatList
        ref={listRef}
        data={messages}
        keyExtractor={(m) => m.id}
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingVertical: 8 }}
        onContentSizeChange={() => listRef.current?.scrollToEnd({ animated: false })}
        ListEmptyComponent={<Text style={s.muted}>No messages yet. Send the first one.</Text>}
        renderItem={({ item }) => {
                    if (item.kind === 'system') {
            const m = item.meta;
            const canOpenTrip = m?.itineraryId && m.type !== 'itinerary_deleted';
            return (
              <View style={s.system}>
                <Text style={s.systemText}>{SYSTEM_ICON[m?.type ?? ''] ?? 'ℹ️'} {item.text}</Text>
                {canOpenTrip && (
                  <Pressable onPress={() => router.push(`/group-itinerary/${id}?itineraryId=${m!.itineraryId}` as any)}>
                    <Text style={s.systemLink}>View trip ›</Text>
                  </Pressable>
                )}
                {m?.type === 'poll_opened' && <Text style={s.systemHint}>Vote in the poll above the messages.</Text>}
              </View>
            );
          }
          const mine = !!myId && item.senderId === myId;
          return (
            <View style={[s.bubble, mine ? s.mine : s.theirs]}>
                            {!mine && <Text style={s.sender}>{(item.senderId && names[item.senderId]) ?? 'Member'}</Text>}
              <Text style={mine ? s.mineText : s.theirsText}>{item.text}</Text>
              {mine && item.flagged && <Text style={s.review}>⚑ Under review</Text>}
            </View>
          );
        }}
      />

      {notice && (
        <ChatNotice
          notice={notice}
          onClose={notice.kind === 'muted' ? undefined : () => setNotice(null)}
          action={
            notice.kind === 'not_member'
              ? { label: 'Back to my groups', onPress: () => router.replace('/groups' as any) }
              : notice.kind === 'connection'
                ? { label: 'Try again', onPress: () => { if (token) getSocket(token).connect(); } }
                : undefined
          }
        />
      )}

      <View style={s.inputRow}>
        <TextInput
          style={[s.input, mutedUntil ? s.inputMuted : null, notice?.kind === 'blocked' ? s.inputBlocked : null]}
          value={text}
          onChangeText={(v) => { setText(v); if (notice?.kind === 'blocked' && !notice.mutedUntil) setNotice(null); }}
          placeholder={mutedUntil ? 'You are muted for now' : 'Write a message...'}
          maxLength={1000}
          onSubmitEditing={send}
          returnKeyType="send"
          editable={!mutedUntil}
        />
        <Pressable
          style={[s.sendBtn, (!text.trim() || sending || !!mutedUntil) && { opacity: 0.5 }]}
          onPress={send}
          disabled={!text.trim() || sending || !!mutedUntil}
        >
          <Text style={s.sendText}>{sending ? '...' : 'Send'}</Text>
        </Pressable>
      </View>
    </KeyboardAvoidingView>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, padding: 20, paddingTop: 48, backgroundColor: '#f8fafc' },
  link: { color: '#0f766e', fontWeight: '600' },
  headRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginVertical: 8 },
  title: { flex: 1, fontSize: 22, fontWeight: '800', color: '#0f172a' },
  pillGhost: { borderWidth: 1, borderColor: '#0f766e', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999 },
  pillGhostText: { color: '#0f766e', fontWeight: '700', fontSize: 13 },
  muted: { color: '#64748b', textAlign: 'center', marginTop: 24 },
  review: { marginTop: 4, fontSize: 11, fontWeight: '700', color: '#fde68a' },
  inputMuted: { backgroundColor: '#f1f5f9', color: '#94a3b8' },
  inputBlocked: { borderColor: '#fca5a5' },
  bubble: { maxWidth: '80%', borderRadius: 14, paddingHorizontal: 12, paddingVertical: 8, marginVertical: 4 },
  mine: { alignSelf: 'flex-end', backgroundColor: '#0f766e' },
  theirs: { alignSelf: 'flex-start', backgroundColor: '#fff', borderWidth: 1, borderColor: '#e2e8f0' },
  mineText: { color: '#fff' },
  theirsText: { color: '#0f172a' },
  sender: { fontSize: 11, fontWeight: '700', color: '#64748b', marginBottom: 2 },
  inputRow: { flexDirection: 'row', gap: 8, paddingTop: 8 },
  input: { flex: 1, borderWidth: 1, borderColor: '#cbd5e1', borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, backgroundColor: '#fff' },
  sendBtn: { backgroundColor: '#0f766e', borderRadius: 12, paddingHorizontal: 16, justifyContent: 'center' },
  sendText: { color: '#fff', fontWeight: '800' },
    presence: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 6 },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#cbd5e1' },
  dotOn: { backgroundColor: '#22c55e' },
  presenceText: { color: '#64748b', fontSize: 12, flex: 1 },
  system: {
    alignSelf: 'center', maxWidth: '92%', backgroundColor: '#f1f5f9', borderColor: '#e2e8f0', borderWidth: 1,
    borderRadius: 12, paddingHorizontal: 12, paddingVertical: 8, marginVertical: 6, alignItems: 'center',
  },
  systemText: { color: '#334155', fontSize: 13, textAlign: 'center' },
  systemLink: { color: '#2563eb', fontWeight: '700', fontSize: 13, marginTop: 4 },
  systemHint: { color: '#64748b', fontSize: 12, marginTop: 2 },
});