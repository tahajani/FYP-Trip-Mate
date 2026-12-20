// The assistant conversation, used inside the home screen sheet (AssistantDock) and the full screen page.
// - empty chat: a welcome card with ready questions; tapping one sends it
// - assistant replies go through FormattedText, so no "**" or "#" marks ever show
// - while waiting, a "thinking" row with the animated logo is shown
// groupId is optional (a group page passes it, then the group questions are offered too).
import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator, FlatList, KeyboardAvoidingView, Platform, Pressable, ScrollView,
  StyleSheet, Text, TextInput, View,
} from 'react-native';
import api from '../services/api';
import { errMsg } from './ui';
import FormattedText from './FormattedText';
import AssistantLogo, { AssistantAvatar } from './AssistantLogo';

type Msg = { role: 'user' | 'assistant'; content: string };
type Prompt = { icon: string; title: string; text: string };

const TEAL = '#0f766e';

const GENERAL_PROMPTS: Prompt[] = [
  { icon: '📍', title: 'Places for me', text: 'Recommend places in Lahore for me' },
  { icon: '⛅', title: 'Weather check', text: 'What is the weather in Islamabad tomorrow?' },
  { icon: '🗓️', title: 'Plan a trip', text: 'Plan a 2 day trip to Lahore starting next Saturday' },
  { icon: '🧳', title: 'My trips', text: 'Show my saved trips' },
  { icon: '🤝', title: 'Travel buddies', text: 'Who can I travel with?' },
  { icon: '🏛️', title: 'Find a place', text: 'Find museums in Karachi' },
];

const GROUP_PROMPTS: Prompt[] = [
  { icon: '⚖️', title: 'Is it fair?', text: 'Is our group plan fair for everyone?' },
  { icon: '❓', title: 'Why these places?', text: 'Why was each place chosen in our plan?' },
  { icon: '📝', title: 'Trip summary', text: 'Summarise our group trip' },
];

export default function AssistantChat({ groupId, compact }: { groupId?: string; compact?: boolean }) {
  const [messages, setMessages] = useState<Msg[]>([]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [loadingHistory, setLoadingHistory] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const listRef = useRef<FlatList<Msg>>(null);

  const prompts = groupId ? [...GROUP_PROMPTS, ...GENERAL_PROMPTS.slice(0, 3)] : GENERAL_PROMPTS;

  useEffect(() => {
    let alive = true;
    api.get('/agent/history')
      .then(({ data }) => { if (alive) setMessages((data.messages || []).map((m: any) => ({ role: m.role, content: m.content }))); })
      .catch(() => {}) // an empty chat is fine if history cannot be loaded
      .finally(() => { if (alive) setLoadingHistory(false); });
    return () => { alive = false; };
  }, []);

  const send = async (value?: string) => {
    const clean = (value ?? text).trim();
    if (!clean || busy) return;
    const next: Msg[] = [...messages, { role: 'user', content: clean }];
    setMessages(next);
    setText('');
    setError(null);
    setBusy(true);
    try {
      // only the last 10 turns are sent; the server allows at most 20
      const { data } = await api.post('/agent/chat', { messages: next.slice(-10), groupId });
      setMessages([...next, { role: 'assistant', content: data.reply || 'Sorry, I could not answer that.' }]);
    } catch (e) {
      setError(errMsg(e, 'The assistant is unavailable right now'));
    } finally {
      setBusy(false);
    }
  };

  const clear = async () => {
    try {
      await api.delete('/agent/history');
      setMessages([]);
    } catch (e) {
      setError(errMsg(e, 'Could not clear the chat'));
    }
  };

  const empty = !loadingHistory && messages.length === 0;

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      {messages.length > 0 && (
        <View style={s.toolbar}>
          <Text style={s.toolbarText}>Your conversation</Text>
          <Pressable onPress={clear} hitSlop={8} style={s.clearBtn}>
            <Text style={s.clearText}>Clear chat</Text>
          </Pressable>
        </View>
      )}
      {loadingHistory && <ActivityIndicator color={TEAL} style={{ marginVertical: 12 }} />}

      {empty ? (
        <ScrollView style={{ flex: 1 }} contentContainerStyle={s.welcome} keyboardShouldPersistTaps="handled">
          <AssistantLogo size={compact ? 56 : 72} />
          <Text style={s.hello}>Hi, I am TripMate AI</Text>
          <Text style={s.helloSub}>
            Ask me about places, weather, your trips and travel companions. Tap a question to start.
          </Text>
          <View style={s.grid}>
            {prompts.map((p) => (
              <Pressable
                key={p.text}
                onPress={() => send(p.text)}
                style={({ pressed }) => [s.card, pressed && s.cardPressed]}
                accessibilityRole="button"
                accessibilityLabel={p.text}
              >
                <View style={s.cardIcon}><Text style={{ fontSize: 18 }}>{p.icon}</Text></View>
                <Text style={s.cardTitle}>{p.title}</Text>
                <Text style={s.cardText} numberOfLines={2}>{p.text}</Text>
              </Pressable>
            ))}
          </View>
        </ScrollView>
      ) : (
        <FlatList
          ref={listRef}
          data={messages}
          keyExtractor={(_, i) => String(i)}
          style={{ flex: 1 }}
          contentContainerStyle={{ paddingVertical: 10, gap: 10 }}
          onContentSizeChange={() => listRef.current?.scrollToEnd({ animated: true })}
          renderItem={({ item }) =>
            item.role === 'user' ? (
              <View style={s.mine}><Text style={s.mineText}>{item.content}</Text></View>
            ) : (
              <View style={s.theirsRow}>
                <AssistantAvatar size={30} />
                <View style={s.theirs}>
                  <FormattedText text={item.content} accent={TEAL} />
                </View>
              </View>
            )
          }
          ListFooterComponent={
            busy ? (
              <View style={s.thinkingRow}>
                <AssistantLogo size={26} thinking />
                <Text style={s.thinkingText}>TripMate AI is thinking…</Text>
              </View>
            ) : undefined
          }
        />
      )}

      {!!error && (
        <View style={s.errorBox}><Text style={s.errorText}>{error}</Text></View>
      )}

      {/* quick questions stay reachable during the chat */}
      {!empty && !loadingHistory && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.chips} contentContainerStyle={{ gap: 8, paddingRight: 8 }}>
          {prompts.map((p) => (
            <Pressable key={p.text} onPress={() => send(p.text)} disabled={busy} style={[s.chip, busy && { opacity: 0.5 }]}>
              <Text style={s.chipText}>{p.icon}  {p.title}</Text>
            </Pressable>
          ))}
        </ScrollView>
      )}

      <View style={s.inputBar}>
        <TextInput
          style={s.input}
          value={text}
          onChangeText={setText}
          placeholder="Ask about places, weather or trips…"
          placeholderTextColor="#94a3b8"
          maxLength={6500}
          onSubmitEditing={() => send()}
          returnKeyType="send"
          blurOnSubmit={false}
        />
        <Pressable
          style={[s.sendBtn, (!text.trim() || busy) && { opacity: 0.45 }]}
          onPress={() => send()}
          disabled={!text.trim() || busy}
          accessibilityLabel="Send message"
        >
          <Text style={s.sendIcon}>➤</Text>
        </Pressable>
      </View>
    </KeyboardAvoidingView>
  );
}

const s = StyleSheet.create({
  toolbar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 6 },
  toolbarText: { fontSize: 12, fontWeight: '700', color: '#94a3b8', letterSpacing: 0.4, textTransform: 'uppercase' },
  clearBtn: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, backgroundColor: '#f1f5f9' },
  clearText: { fontSize: 12, fontWeight: '700', color: '#475569' },

  welcome: { alignItems: 'center', paddingVertical: 18, paddingHorizontal: 4 },
  hello: { fontSize: 22, fontWeight: '800', color: '#0f172a', marginTop: 10 },
  helloSub: { fontSize: 14, color: '#64748b', textAlign: 'center', marginTop: 6, marginBottom: 18, maxWidth: 340, lineHeight: 20 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, justifyContent: 'center', width: '100%' },
  card: {
    width: '47%', minWidth: 140, flexGrow: 1, backgroundColor: '#fff', borderRadius: 16, padding: 12,
    borderWidth: 1, borderColor: '#e2e8f0',
    shadowColor: '#0f172a', shadowOpacity: 0.06, shadowRadius: 8, shadowOffset: { width: 0, height: 3 }, elevation: 1,
  },
  cardPressed: { borderColor: TEAL, backgroundColor: '#f0fdfa' },
  cardIcon: { width: 34, height: 34, borderRadius: 10, backgroundColor: '#ccfbf1', alignItems: 'center', justifyContent: 'center', marginBottom: 8 },
  cardTitle: { fontSize: 14, fontWeight: '800', color: '#0f172a' },
  cardText: { fontSize: 12.5, color: '#64748b', marginTop: 2, lineHeight: 17 },

  mine: {
    alignSelf: 'flex-end', maxWidth: '82%', backgroundColor: TEAL,
    borderRadius: 18, borderBottomRightRadius: 6, paddingHorizontal: 14, paddingVertical: 10,
  },
  mineText: { color: '#fff', fontSize: 15, lineHeight: 21 },
  theirsRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, maxWidth: '92%' },
  theirs: {
    flexShrink: 1, backgroundColor: '#fff', borderRadius: 18, borderBottomLeftRadius: 6,
    paddingHorizontal: 14, paddingVertical: 10, borderWidth: 1, borderColor: '#e2e8f0',
  },
  thinkingRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 6 },
  thinkingText: { color: '#64748b', fontStyle: 'italic', fontSize: 13 },

  errorBox: { backgroundColor: '#fef2f2', borderRadius: 10, padding: 10, marginTop: 6 },
  errorText: { color: '#b91c1c', fontSize: 13 },

  chips: { flexGrow: 0, marginTop: 6 },
  chip: { backgroundColor: '#f0fdfa', borderColor: '#99f6e4', borderWidth: 1, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 7 },
  chipText: { color: TEAL, fontWeight: '700', fontSize: 12.5 },

  inputBar: {
    flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 8,
    backgroundColor: '#fff', borderRadius: 999, borderWidth: 1, borderColor: '#e2e8f0', paddingLeft: 16, paddingRight: 5, paddingVertical: 5,
  },
  input: { flex: 1, fontSize: 15, color: '#0f172a', paddingVertical: Platform.OS === 'web' ? 8 : 6 },
  sendBtn: { width: 40, height: 40, borderRadius: 20, backgroundColor: TEAL, alignItems: 'center', justifyContent: 'center' },
  sendIcon: { color: '#fff', fontSize: 16, marginLeft: 2 },
});