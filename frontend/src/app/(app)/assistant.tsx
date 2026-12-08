import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import AssistantChat from '../../components/AssistantChat';
import AssistantLogo from '../../components/AssistantLogo';
import { ui } from '../../components/ui';

// Open it as /assistant, or /assistant?groupId=<id> from a group page (then "why did we get these places?" works).
export default function AssistantScreen() {
  const { groupId } = useLocalSearchParams<{ groupId?: string }>();
  const router = useRouter();
  return (
    <View style={[ui.container, { width: '100%', maxWidth: 760, alignSelf: 'center' }]}>
      <Pressable onPress={() => (router.canGoBack() ? router.back() : router.replace('/' as any))}>
        <Text style={ui.link}>← Back</Text>
      </Pressable>
      <View style={s.head}>
        <AssistantLogo size={40} />
        <View>
          <Text style={s.title}>TripMate AI</Text>
          <Text style={s.sub}>Places, weather, trips and companions</Text>
        </View>
      </View>
      <AssistantChat groupId={groupId} />
    </View>
  );
}

const s = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: 10, marginVertical: 8 },
  title: { fontSize: 22, fontWeight: '800', color: '#0f172a' },
  sub: { fontSize: 13, color: '#64748b' },
});