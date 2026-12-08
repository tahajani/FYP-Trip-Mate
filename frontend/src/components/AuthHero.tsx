// Photo header for the login and sign-up screens; the form card overlaps its bottom edge.
import { ImageBackground, ImageSourcePropType, StyleSheet, Text, View } from 'react-native';

type Props = { image: ImageSourcePropType; caption: string };

export default function AuthHero({ image, caption }: Props) {
  return (
    <ImageBackground resizeMode="cover" source={image} style={s.hero} imageStyle={s.image}>
      <View style={s.shade}>
        <View style={s.brandRow}>
          <View style={s.logo}><Text style={s.logoText}>🧭</Text></View>
          <Text style={s.brand}>TripMate</Text>
        </View>
        <Text style={s.tagline}>Travel Pakistan together</Text>
        <Text style={s.caption}>{caption}</Text>
      </View>
    </ImageBackground>
  );
}

const s = StyleSheet.create({
  hero: { height: 300, width: '100%' },
  image: { width: '100%', height: '100%' },
  shade: { flex: 1, backgroundColor: 'rgba(15,23,42,0.45)', paddingHorizontal: 24, paddingTop: 64, paddingBottom: 64, justifyContent: 'flex-end' },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  logo: { width: 40, height: 40, borderRadius: 12, backgroundColor: 'rgba(255,255,255,0.95)', alignItems: 'center', justifyContent: 'center' },
  logoText: { fontSize: 20 },
  brand: { color: '#fff', fontSize: 26, fontWeight: '800' },
  tagline: { color: '#fff', fontSize: 30, fontWeight: '800', marginTop: 18, maxWidth: 420 },
  caption: { color: 'rgba(255,255,255,0.8)', fontSize: 12, fontWeight: '600', marginTop: 6, letterSpacing: 0.4 },
});
