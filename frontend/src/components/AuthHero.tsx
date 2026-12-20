// Photo header for the login and sign-up screens: a swipeable slider of the four cities.
// The form card overlaps its bottom edge, so the caption and dots sit a little higher.
import { StyleSheet, Text, View } from 'react-native';
import PhotoCarousel, { Slide } from './PhotoCarousel';
import { DESTINATIONS } from '../constants/destinations';

type Props = { startWith?: string; title?: string }; // startWith = a city slug, for example 'karachi'

export default function AuthHero({ startWith = 'lahore', title = 'Travel Pakistan together' }: Props) {
  const cities = DESTINATIONS.filter((d) => d.image);
  const start = Math.max(0, cities.findIndex((d) => d.slug === startWith));

  const slides: Slide[] = cities.map((d) => ({
    key: d.slug,
    image: d.image!,
    content: (
      <View style={s.captionWrap}>
        <View style={s.captionPill}>
          <Text style={s.captionText}>{(d.landmark ?? d.name).toUpperCase()}  ·  {d.name.toUpperCase()}</Text>
        </View>
      </View>
    ),
  }));

  return (
    <PhotoCarousel
      slides={slides}
      height={330}
      initialIndex={start}
      dotsBottom={62}
      overlay={
        <View pointerEvents="none" style={s.top}>
          <View style={s.brandRow}>
            <View style={s.logo}><Text style={s.logoText}>🧭</Text></View>
            <Text style={s.brand}>TripMate</Text>
          </View>
          <Text style={s.tagline}>{title}</Text>
        </View>
      }
    />
  );
}

const s = StyleSheet.create({
  top: { paddingHorizontal: 24, paddingTop: 56 },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  logo: { width: 40, height: 40, borderRadius: 12, backgroundColor: 'rgba(255,255,255,0.95)', alignItems: 'center', justifyContent: 'center' },
  logoText: { fontSize: 20 },
  brand: { color: '#fff', fontSize: 26, fontWeight: '800' },
  tagline: { color: '#fff', fontSize: 30, fontWeight: '800', marginTop: 16, maxWidth: 420 },
  captionWrap: { flex: 1, justifyContent: 'flex-end', paddingHorizontal: 24, paddingBottom: 84 },
  captionPill: {
    alignSelf: 'flex-start', backgroundColor: 'rgba(15,23,42,0.45)', borderRadius: 999,
    paddingHorizontal: 12, paddingVertical: 6, borderWidth: 1, borderColor: 'rgba(255,255,255,0.25)',
  },
  captionText: { color: '#fff', fontSize: 11, fontWeight: '700', letterSpacing: 0.6 },
});