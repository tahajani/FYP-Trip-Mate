// A notice card above the chat input: why a message was not sent, a mute, a slow-down, a connection problem.
// Every notice says what happened, why, and what the user can do next, in plain English.
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

export type ChatNoticeData =
  | { kind: 'blocked'; label?: string; mutedUntil?: string | null }
  | { kind: 'muted'; mutedUntil: string }
  | { kind: 'flagged'; label?: string }
  | { kind: 'rate_limited' }
  | { kind: 'too_long' }
  | { kind: 'not_member' }
  | { kind: 'connection' }
  | { kind: 'error'; message: string };

type Tone = 'danger' | 'warning' | 'muted' | 'info';

const TONES: Record<Tone, { bg: string; border: string; accent: string; title: string; text: string }> = {
  danger: { bg: '#fef2f2', border: '#fecaca', accent: '#dc2626', title: '#991b1b', text: '#7f1d1d' },
  warning: { bg: '#fffbeb', border: '#fde68a', accent: '#d97706', title: '#92400e', text: '#78350f' },
  muted: { bg: '#f5f3ff', border: '#ddd6fe', accent: '#7c3aed', title: '#5b21b6', text: '#4c1d95' },
  info: { bg: '#f1f5f9', border: '#cbd5e1', accent: '#475569', title: '#1e293b', text: '#334155' },
};

const BLOCK_REASON: Record<string, string> = {
  sexual: 'It contains sexual or vulgar language.',
  threat: 'It contains a threat. Threats are never allowed, even as a joke.',
  abuse: 'It contains abusive language.',
};

const clock = (iso: string) => new Date(iso).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });

// "in 12 min" / "in less than a minute"; refreshed every 15 seconds while the notice is open
function useTimeLeft(iso?: string | null) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!iso) return;
    const t = setInterval(() => setNow(Date.now()), 15000);
    return () => clearInterval(t);
  }, [iso]);
  if (!iso) return null;
  const min = Math.ceil((new Date(iso).getTime() - now) / 60000);
  if (min <= 0) return null;
  return min === 1 ? 'in less than a minute' : `in ${min} min`;
}

function contentOf(n: ChatNoticeData, left: string | null): { tone: Tone; icon: string; title: string; lines: string[] } {
  switch (n.kind) {
    case 'blocked':
      return {
        tone: 'danger',
        icon: '🚫',
        title: 'Message not sent',
        lines: [
          BLOCK_REASON[n.label ?? ''] ?? BLOCK_REASON.abuse,
          n.mutedUntil
            ? `Because of repeated messages like this, you are muted in this group until ${clock(n.mutedUntil)}${left ? ` (${left})` : ''}.`
            : 'Your text is still in the box, so you can change it and send again. Repeated violations lead to a short mute.',
        ],
      };
    case 'muted':
      return {
        tone: 'muted',
        icon: '🔇',
        title: 'You are muted in this group',
        lines: [
          `You can send messages again at ${clock(n.mutedUntil)}${left ? ` (${left})` : ''}.`,
          'You can still read the chat, view the trip and use the assistant.',
        ],
      };
    case 'flagged':
      return {
        tone: 'warning',
        icon: '⚑',
        title: 'Sent, and marked for review',
        lines: ['Your message was delivered, but it may sound rude to others, so a moderator can review it.'],
      };
    case 'rate_limited':
      return { tone: 'warning', icon: '⏳', title: 'Slow down a little', lines: ['You are sending messages too fast. Wait a few seconds and try again.'] };
    case 'too_long':
      return { tone: 'warning', icon: '✂️', title: 'Message too long', lines: ['A message can be at most 1000 characters. Split it into two messages.'] };
    case 'not_member':
      return { tone: 'danger', icon: '👋', title: 'You are no longer in this group', lines: ['You left or were removed from this group, so you cannot send messages here.'] };
    case 'connection':
      return { tone: 'info', icon: '📡', title: 'Connection problem', lines: ['We cannot reach the chat server right now. Check your internet connection.'] };
    default:
      return { tone: 'info', icon: 'ℹ️', title: 'Something went wrong', lines: [n.message] };
  }
}

type Props = {
  notice: ChatNoticeData;
  onClose?: () => void;
  action?: { label: string; onPress: () => void };
};

export default function ChatNotice({ notice, onClose, action }: Props) {
  const until = notice.kind === 'muted' ? notice.mutedUntil : notice.kind === 'blocked' ? notice.mutedUntil : null;
  const left = useTimeLeft(until);
  const c = contentOf(notice, left);
  const t = TONES[c.tone];

  return (
    <View
      style={[s.card, { backgroundColor: t.bg, borderColor: t.border, borderLeftColor: t.accent }]}
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
    >
      <View style={[s.iconWrap, { backgroundColor: t.border }]}>
        <Text style={s.icon}>{c.icon}</Text>
      </View>
      <View style={s.body}>
        <Text style={[s.title, { color: t.title }]}>{c.title}</Text>
        {c.lines.map((line, i) => (
          <Text key={i} style={[s.line, { color: t.text }]}>{line}</Text>
        ))}
        {action && (
          <Pressable onPress={action.onPress} style={[s.action, { borderColor: t.accent }]}>
            <Text style={[s.actionText, { color: t.accent }]}>{action.label}</Text>
          </Pressable>
        )}
      </View>
      {onClose && (
        <Pressable onPress={onClose} hitSlop={10} accessibilityLabel="Dismiss notice" style={s.close}>
          <Text style={[s.closeText, { color: t.text }]}>✕</Text>
        </Pressable>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  card: {
    flexDirection: 'row', gap: 10, alignItems: 'flex-start', borderWidth: 1, borderLeftWidth: 4,
    borderRadius: 14, padding: 12, marginVertical: 6,
  },
  iconWrap: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  icon: { fontSize: 16 },
  body: { flex: 1, gap: 3 },
  title: { fontSize: 14, fontWeight: '800' },
  line: { fontSize: 13, lineHeight: 18 },
  action: { alignSelf: 'flex-start', marginTop: 6, borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 6 },
  actionText: { fontWeight: '700', fontSize: 13 },
  close: { padding: 2 },
  closeText: { fontSize: 14, fontWeight: '700', opacity: 0.7 },
});