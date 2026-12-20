import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import AssistantChat from '../../components/AssistantChat';
import AssistantLogo from '../../components/AssistantLogo';

// Open it as /assistant, or /assistant?groupId=<id> from a group page (then "why did we get these places?" works).
export default function AssistantScreen() {
  const { groupId } = useLocalSearchParams<{ groupId?: string }>();
  const router = useRouter();
  return (
    <View style={s.screen}>
      <View style={s.header}>
        <View style={s.headerInner}>
          <Pressable
            onPress={() => (router.canGoBack() ? router.back() : router.replace('/' as any))}
            style={s.back}
            accessibilityLabel="Go back"
          >
            <Text style={s.backText}>←</Text>
          </Pressable>
          <AssistantLogo size={42} />
          <View style={{ flexShrink: 1 }}>
            <Text style={s.title}>TripMate AI</Text>
            <View style={s.onlineRow}>
              <View style={s.onlineDot} />
              <Text style={s.sub}>Places, weather, trips and companions</Text>
            </View>
          </View>
        </View>
      </View>
      <View style={s.body}>
        <AssistantChat groupId={groupId} />
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#f8fafc' },
  header: { backgroundColor: '#fff', borderBottomWidth: 1, borderBottomColor: '#e2e8f0', paddingTop: 44, paddingBottom: 12 },
  headerInner: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, width: '100%', maxWidth: 760, alignSelf: 'center' },
  back: { width: 36, height: 36, borderRadius: 18, backgroundColor: '#f1f5f9', alignItems: 'center', justifyContent: 'center' },
  backText: { fontSize: 18, color: '#0f172a', fontWeight: '700' },
  title: { fontSize: 20, fontWeight: '800', color: '#0f172a' },
  onlineRow: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 1 },
  onlineDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: '#22c55e' },
  sub: { fontSize: 12.5, color: '#64748b' },
  body: { flex: 1, width: '100%', maxWidth: 760, alignSelf: 'center', paddingHorizontal: 16, paddingBottom: 16 },
});