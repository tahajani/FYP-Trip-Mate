// One place on the destination screen: rank, name, why it fits the user, match bar, visit time.
import { View, Text, Pressable, StyleSheet } from 'react-native';
import { INTERESTS } from '../constants/interests';
import { categoryLabel } from '../utils/labels';
import type { RankedPlace } from '../services/destinations';
import { colors } from './auth-styles';

type Props = { place: RankedPlace; rank: number; onPress?: () => void };

const iconOf = (key: string) => INTERESTS.find((i) => i.key === key)?.icon ?? '📍';
const kindLabel = (k: string) => k.replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase());

export default function PlaceListItem({ place: p, rank, onPress }: Props) {
  const fits = p.matched.length > 0;
  return (
    <Pressable style={({ pressed }) => [s.row, pressed && onPress && s.pressed]} onPress={onPress} disabled={!onPress}>
      <View style={[s.rank, fits ? s.rankOn : null]}>
        <Text style={[s.rankText, fits ? s.rankTextOn : null]}>{rank}</Text>
      </View>

      <View style={s.main}>
        <Text style={s.name} numberOfLines={1}>{p.name}</Text>
        <Text style={s.meta} numberOfLines={1}>
          {p.categories.slice(0, 3).map(iconOf).join(' ')}  {kindLabel(p.kind)} · ~{p.visitMinutes} min
        </Text>
        <Text style={[s.why, !fits && s.whyMuted]} numberOfLines={1}>
          {fits ? `Fits your ${p.matched.map(categoryLabel).join(', ')}` : `Not one of your interests: ${categoryLabel(p.categories[0] ?? 'attraction')}`}
        </Text>
      </View>

      <View style={s.matchBox}>
        <Text style={s.matchPct}>{p.matchPct}%</Text>
        <View style={s.track}>
          <View style={[s.fill, { width: `${Math.max(4, p.matchPct)}%` }]} />
        </View>
        <Text style={s.matchLabel}>match</Text>
      </View>
    </Pressable>
  );
}

const s = StyleSheet.create({
  row: {
    flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: '#fff',
    borderRadius: 16, borderWidth: 1, borderColor: colors.border, padding: 12,
  },
  pressed: { opacity: 0.85 },
  rank: {
    width: 32, height: 32, borderRadius: 16, backgroundColor: '#f1f5f9',
    alignItems: 'center', justifyContent: 'center',
  },
  rankOn: { backgroundColor: colors.primary },
  rankText: { fontWeight: '800', color: colors.muted, fontSize: 13 },
  rankTextOn: { color: '#fff' },
  main: { flex: 1, gap: 2 },
  name: { fontSize: 15, fontWeight: '700', color: colors.text },
  meta: { fontSize: 12, color: colors.muted },
  why: { fontSize: 12, color: '#047857', fontWeight: '600' },
  whyMuted: { color: colors.muted, fontWeight: '400' },
  matchBox: { width: 64, alignItems: 'flex-end', gap: 3 },
  matchPct: { fontSize: 15, fontWeight: '800', color: colors.text },
  track: { width: 56, height: 6, borderRadius: 3, backgroundColor: '#e2e8f0', overflow: 'hidden' },
  fill: { height: 6, borderRadius: 3, backgroundColor: colors.primary },
  matchLabel: { fontSize: 10, color: colors.muted },
});
