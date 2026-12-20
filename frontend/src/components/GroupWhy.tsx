// Explains a group trip in plain words. Used by the group trip screen and by the trip editor.
//  - FairnessCard: how much of the plan fits each member, with one verdict line
//  - PlaceWhy:     why one place is in the plan (everyone likes it / it was someone's turn / added by hand)
//  - useGroupNames: member id -> name, for the two components above
import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import api from '../services/api';

export type MemberScore = { userId: string; score: number };
export type Satisfaction = { userId: string; avgScore: number };
export type GroupPlaceInfo = {
  source?: string;
  selectedFor?: string | null;
  memberScores?: MemberScore[];
  reason?: string;
};
export type NameOf = (id?: string | null) => string;

// the same limits as the backend fairness rule (services/fairness.js)
const LOW_AVG = 0.4;
const MAX_GAP = 0.25;

const pct = (x?: number) => Math.round((x ?? 0) * 100);
export const scoreColor = (x: number) => (x >= 0.6 ? '#16a34a' : x >= LOW_AVG ? '#d97706' : '#dc2626');
const AVATAR_COLORS = ['#0f766e', '#7c3aed', '#ea580c', '#0891b2', '#db2777', '#4d7c0f'];
const avatarColor = (id: string) => AVATAR_COLORS[[...id].reduce((a, c) => a + c.charCodeAt(0), 0) % AVATAR_COLORS.length];

// member id -> name. `known` comes with the trip from the server (memberNames);
// the group is also asked, in case an older backend does not send names.
export function useGroupNames(groupId?: string | null, known?: Record<string, string> | null) {
  const [names, setNames] = useState<Record<string, string>>({});
  useEffect(() => {
    if (!groupId) return;
    let alive = true;
    api.get(`/groups/${String(groupId)}`)
      .then(({ data }) => {
        const g = data?.group ?? data;
        const map: Record<string, string> = {};
        (g?.members || []).forEach((m: any) => {
          const u = m.userId;
          if (u && typeof u === 'object') map[String(u._id ?? u.id)] = u.name || u.email || 'Member';
        });
        if (alive) setNames(map);
      })
      .catch((e) => console.warn('Could not load member names', e?.response?.data ?? e?.message));
    return () => { alive = false; };
  }, [groupId]);
  const nameOf: NameOf = (id) => {
    if (!id) return 'A member';
    const key = String(typeof id === 'object' ? (id as any)._id : id);
    return known?.[key] || names[key] || 'A member';
  };
  return nameOf;
}

export function Avatar({ id, name, size = 28 }: { id: string; name: string; size?: number }) {
  return (
    <View style={[s.avatar, { width: size, height: size, borderRadius: size / 2, backgroundColor: avatarColor(id) }]}>
      <Text style={[s.avatarText, { fontSize: size * 0.42 }]}>{name.charAt(0).toUpperCase()}</Text>
    </View>
  );
}

export function FairnessCard({ satisfaction, nameOf }: { satisfaction?: Satisfaction[]; nameOf: NameOf }) {
  if (!satisfaction?.length) return null;
  const rows = [...satisfaction].sort((a, b) => b.avgScore - a.avgScore);
  const best = rows[0];
  const worst = rows[rows.length - 1];
  const fair = worst.avgScore >= LOW_AVG && best.avgScore - worst.avgScore <= MAX_GAP;

  return (
    <View style={s.card}>
      <Text style={s.cardTitle}>Is this plan fair?</Text>
      <View style={[s.verdict, fair ? s.verdictOk : s.verdictWarn]}>
        <Text style={[s.verdictText, { color: fair ? '#166534' : '#92400e' }]}>
          {fair
            ? `Fair for everyone. Even the least matched member gets ${pct(worst.avgScore)}%.`
            : `${nameOf(worst.userId)} gets fewer favourite places (${pct(worst.avgScore)}%). The group can vote or regenerate.`}
        </Text>
      </View>
      {rows.map((m) => (
        <View key={m.userId} style={s.memberRow}>
          <Avatar id={m.userId} name={nameOf(m.userId)} />
          <Text style={s.memberName} numberOfLines={1}>{nameOf(m.userId)}</Text>
          <View style={s.barBg}>
            <View style={[s.barFill, { width: `${Math.min(100, pct(m.avgScore))}%`, backgroundColor: scoreColor(m.avgScore) }]} />
          </View>
          <Text style={[s.memberPct, { color: scoreColor(m.avgScore) }]}>{pct(m.avgScore)}%</Text>
        </View>
      ))}
      <Text style={s.caption}>How well the chosen places match each member's interests.</Text>
    </View>
  );
}

// short "why is this place here" block for one place of a group trip
export function PlaceWhy({ place, nameOf }: { place: GroupPlaceInfo; nameOf: NameOf }) {
  let tag: { icon: string; text: string; bg: string; fg: string } | null = null;
  let why = '';
  if (place.source === 'consensus') {
    tag = { icon: '🤝', text: 'Everyone likes it', bg: '#dcfce7', fg: '#166534' };
    why = 'It matches the interests of every member.';
  } else if (place.source === 'roundrobin') {
    const who = nameOf(place.selectedFor);
    tag = { icon: '🎯', text: `${who}'s pick`, bg: '#ffedd5', fg: '#9a3412' };
    why = `Chosen in ${who}'s turn, so their interests are covered too.`;
  } else if (place.source === 'manual') {
    tag = { icon: '✋', text: 'Added by hand', bg: '#ede9fe', fg: '#6d28d9' };
    why = 'The group owner added this place.';
  }
  const scores = [...(place.memberScores ?? [])].sort((a, b) => b.score - a.score);
  if (!tag && !scores.length) return null;

  return (
    <View style={s.why}>
      {tag && (
        <View style={s.whyTop}>
          <View style={[s.tag, { backgroundColor: tag.bg }]}>
            <Text style={[s.tagText, { color: tag.fg }]}>{tag.icon} {tag.text}</Text>
          </View>
          <Text style={s.whyText}>{why}</Text>
        </View>
      )}
      {scores.length > 0 && (
        <View style={s.chips}>
          {scores.map((m) => (
            <View key={m.userId} style={[s.chip, { borderColor: scoreColor(m.score) }]}>
              <View style={[s.dot, { backgroundColor: scoreColor(m.score) }]} />
              <Text style={s.chipText}>{nameOf(m.userId)} {pct(m.score)}%</Text>
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

// tiny legend under the plan, so the percentages are understood
export function ScoreLegend() {
  return (
    <View style={s.legend}>
      {[['#16a34a', 'Loves it'], ['#d97706', 'Okay'], ['#dc2626', 'Not their type']].map(([c, t]) => (
        <View key={t} style={s.legendItem}>
          <View style={[s.dot, { backgroundColor: c }]} />
          <Text style={s.legendText}>{t}</Text>
        </View>
      ))}
    </View>
  );
}

const s = StyleSheet.create({
  card: { backgroundColor: '#fff', borderRadius: 20, padding: 16, marginTop: 16, borderWidth: 1, borderColor: '#e7e5e4' },
  cardTitle: { fontSize: 17, fontWeight: '800', color: '#0f172a' },
  verdict: { borderRadius: 12, padding: 10, marginTop: 10, marginBottom: 6 },
  verdictOk: { backgroundColor: '#f0fdf4' },
  verdictWarn: { backgroundColor: '#fffbeb' },
  verdictText: { fontSize: 13.5, fontWeight: '600', lineHeight: 19 },
  memberRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 10 },
  memberName: { width: 90, fontWeight: '700', color: '#0f172a', fontSize: 13.5 },
  memberPct: { width: 42, textAlign: 'right', fontWeight: '800', fontSize: 13 },
  barBg: { flex: 1, height: 8, borderRadius: 4, backgroundColor: '#f1f5f9', overflow: 'hidden' },
  barFill: { height: 8, borderRadius: 4 },
  caption: { color: '#94a3b8', fontSize: 12, marginTop: 10 },
  avatar: { alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: '#fff', fontWeight: '800' },
  why: { marginTop: 10, paddingTop: 10, borderTopWidth: 1, borderTopColor: '#f1f5f9', gap: 8 },
  whyTop: { gap: 6 },
  tag: { alignSelf: 'flex-start', borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  tagText: { fontSize: 12, fontWeight: '800' },
  whyText: { color: '#475569', fontSize: 13 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 5, borderWidth: 1, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3, backgroundColor: '#fff' },
  chipText: { fontSize: 12, fontWeight: '600', color: '#334155' },
  dot: { width: 7, height: 7, borderRadius: 4 },
  legend: { flexDirection: 'row', gap: 14, marginTop: 8, flexWrap: 'wrap' },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  legendText: { fontSize: 12, color: '#64748b' },
});