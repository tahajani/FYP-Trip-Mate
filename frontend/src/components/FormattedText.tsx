// Shows an assistant reply in a clean, readable layout.
// Any markdown marks (**, __, #, `) are removed, so they never appear on screen; the structure is drawn instead:
//   "Day 1:"                 -> section title
//   "1. Lahore Fort - ..."   -> numbered card row with a round badge
//   "- Food Street - ..."    -> bullet row with a coloured dot
//   "Tip: ..."  / "Note: ..." -> soft highlighted box
// In list rows, "Name - detail" shows the name in bold.
import { StyleSheet, Text, TextStyle, View } from 'react-native';

type Props = { text: string; color?: string; accent?: string };

type Block =
  | { kind: 'p'; text: string }
  | { kind: 'title'; text: string }
  | { kind: 'num'; n: string; text: string }
  | { kind: 'dot'; text: string }
  | { kind: 'tip'; label: string; text: string }
  | { kind: 'gap' };

// removes markdown marks but keeps the words (and keeps things like "5*3")
export function stripMarks(t: string): string {
  return t
    .replace(/\*\*\*?|__/g, '')
    .replace(/(^|[\s(])\*(\S[^*]*?\S|\S)\*(?=[\s).,!?:;]|$)/g, '$1$2')
    .replace(/`+/g, '')
    .replace(/^>\s?/, '')
    .replace(/~~/g, '')
    .replace(/(^|\s)_([^_\s][^_]*?)_(?=[\s.,!?:;)]|$)/g, '$1$2')
    // any "*" still left, except a multiplication like 5*3
    .replace(/\*+/g, (m, i: number, s: string) => (/\d\s*$/.test(s.slice(0, i)) && /^\s*\d/.test(s.slice(i + m.length)) ? m : ''))
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function toBlocks(raw: string): Block[] {
  const out: Block[] = [];
  for (const line of String(raw || '').replace(/\r/g, '').split('\n')) {
    let t = line.trim();
    if (!t || /^\|?\s*:?-{3,}/.test(t)) { if (out.length && out[out.length - 1].kind !== 'gap') out.push({ kind: 'gap' }); continue; }
    if (/^\|.*\|$/.test(t)) t = t.slice(1, -1).split('|').map((c) => c.trim()).filter(Boolean).join(' - ');
    let m: RegExpExecArray | null;
    if ((m = /^#{1,6}\s+(.*)$/.exec(t))) { out.push({ kind: 'title', text: stripMarks(m[1]).replace(/:$/, '') }); continue; }
    if ((m = /^(\d+)[.)\]]\s+(.*)$/.exec(t))) { out.push({ kind: 'num', n: m[1], text: stripMarks(m[2]) }); continue; }
    if ((m = /^[-*•●▪]\s+(.*)$/.exec(t))) { out.push({ kind: 'dot', text: stripMarks(m[1]) }); continue; }
    const clean = stripMarks(t);
    if ((m = /^(tip|note|note that|remember|important|suggestion)\s*:\s*(.*)$/i.exec(clean))) { out.push({ kind: 'tip', label: m[1], text: m[2] }); continue; }
    // a short line ending with ":" introduces a list -> title
    if (/:$/.test(clean) && clean.length <= 60) { out.push({ kind: 'title', text: clean.slice(0, -1) }); continue; }
    out.push({ kind: 'p', text: clean });
  }
  while (out.length && out[out.length - 1].kind === 'gap') out.pop();
  return out.filter((b) => !(b.kind === 'title' && !b.text));
}

// "Lahore Fort - Mughal fort" / "Lahore Fort: Mughal fort" -> bold name + detail
function Row({ text, style }: { text: string; style: TextStyle }) {
  const m = /^(.{2,48}?)\s(?:-|–|—)\s(.+)$/.exec(text) || /^([^:]{2,40}):\s(.+)$/.exec(text);
  if (!m) return <Text style={style}>{text}</Text>;
  return (
    <Text style={style}>
      <Text style={s.bold}>{m[1]}</Text>
      <Text style={s.muted}>{'  ·  '}</Text>
      {m[2]}
    </Text>
  );
}

export default function FormattedText({ text, color = '#1e293b', accent = '#6d28d9' }: Props) {
  const base: TextStyle = { ...StyleSheet.flatten(s.text), color };
  const blocks = toBlocks(text);
  return (
    <View style={s.wrap}>
      {blocks.map((b, i) => {
        switch (b.kind) {
          case 'gap':
            return <View key={i} style={{ height: 4 }} />;
          case 'title':
            return (
              <View key={i} style={[s.titleRow, i > 0 && { marginTop: 6 }]}>
                <View style={[s.titleBar, { backgroundColor: accent }]} />
                <Text style={[base, s.title]}>{b.text}</Text>
              </View>
            );
          case 'num':
            return (
              <View key={i} style={s.numRow}>
                <View style={[s.badge, { backgroundColor: accent }]}><Text style={s.badgeText}>{b.n}</Text></View>
                <View style={{ flex: 1 }}><Row text={b.text} style={base} /></View>
              </View>
            );
          case 'dot':
            return (
              <View key={i} style={s.dotRow}>
                <View style={[s.dot, { backgroundColor: accent }]} />
                <View style={{ flex: 1 }}><Row text={b.text} style={base} /></View>
              </View>
            );
          case 'tip':
            return (
              <View key={i} style={s.tip}>
                <Text style={s.tipIcon}>💡</Text>
                <Text style={[base, { flex: 1 }]}>
                  <Text style={s.tipLabel}>{b.label.charAt(0).toUpperCase() + b.label.slice(1)}: </Text>
                  {b.text}
                </Text>
              </View>
            );
          default:
            return <Text key={i} style={base}>{b.text}</Text>;
        }
      })}
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { gap: 6 },
  text: { fontSize: 15, lineHeight: 22 },
  bold: { fontWeight: '700' },
  muted: { color: '#94a3b8' },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  titleBar: { width: 4, height: 18, borderRadius: 2 },
  title: { fontWeight: '800', fontSize: 15.5 },
  numRow: {
    flexDirection: 'row', alignItems: 'flex-start', gap: 10,
    backgroundColor: '#f8fafc', borderRadius: 12, paddingVertical: 8, paddingHorizontal: 10,
    borderWidth: 1, borderColor: '#eef2f7',
  },
  badge: { width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center', marginTop: 0 },
  badgeText: { color: '#fff', fontWeight: '800', fontSize: 12 },
  dotRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, paddingLeft: 4 },
  dot: { width: 7, height: 7, borderRadius: 4, marginTop: 8 },
  tip: {
    flexDirection: 'row', gap: 8, alignItems: 'flex-start', marginTop: 2,
    backgroundColor: '#fef3c7', borderRadius: 12, paddingVertical: 8, paddingHorizontal: 10,
    borderLeftWidth: 3, borderLeftColor: '#f59e0b',
  },
  tipIcon: { fontSize: 15, lineHeight: 22 },
  tipLabel: { fontWeight: '800', color: '#92400e' },
});