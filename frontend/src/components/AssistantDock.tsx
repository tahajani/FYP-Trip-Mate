// Opens the assistant from any screen.
// Default: a floating "Ask TripMate AI" button (home screen). compact: a small pill for a header (group chat screen).
// On phones the chat slides up as a bottom sheet; on a wide web window it opens as a floating card at the bottom right.
// The header has a "Full screen" button that opens the /assistant page.
import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Modal, Platform, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useRouter } from 'expo-router';
import AssistantChat from './AssistantChat';
import AssistantLogo from './AssistantLogo';

const native = Platform.OS !== 'web';

export default function AssistantDock({ groupId, compact }: { groupId?: string; compact?: boolean }) {
  const [open, setOpen] = useState(false);
  const router = useRouter();
  const { width, height } = useWindowDimensions();
  const wide = width >= 760;
  const anim = useRef(new Animated.Value(0)).current; // 0 = closed, 1 = open
  const bob = useRef(new Animated.Value(0)).current; // gentle up-down of the floating button

  useEffect(() => {
    if (compact) return;
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(bob, { toValue: 1, duration: 1400, easing: Easing.inOut(Easing.quad), useNativeDriver: native }),
      Animated.timing(bob, { toValue: 0, duration: 1400, easing: Easing.inOut(Easing.quad), useNativeDriver: native }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [compact, bob]);

  useEffect(() => {
    if (!open) return;
    anim.setValue(0);
    Animated.spring(anim, { toValue: 1, damping: 18, stiffness: 160, mass: 0.9, useNativeDriver: native }).start();
  }, [open, anim]);

  const close = (after?: () => void) => {
    Animated.timing(anim, { toValue: 0, duration: 200, easing: Easing.in(Easing.quad), useNativeDriver: native })
      .start(() => { setOpen(false); after?.(); });
  };

  const openFull = () =>
    close(() => router.push((groupId ? `/assistant?groupId=${groupId}` : '/assistant') as any));

  const sheetH = wide ? Math.min(640, height - 48) : Math.round(height * 0.86);
  const translateY = anim.interpolate({ inputRange: [0, 1], outputRange: [wide ? 40 : sheetH, 0] });
  const scale = anim.interpolate({ inputRange: [0, 1], outputRange: [wide ? 0.94 : 1, 1] });
  const floatY = bob.interpolate({ inputRange: [0, 1], outputRange: [0, -4] });

  return (
    <>
      {compact ? (
        <Pressable style={s.pill} onPress={() => setOpen(true)} accessibilityLabel="Open assistant">
          <AssistantLogo size={18} still />
          <Text style={s.pillText}>Ask AI</Text>
        </Pressable>
      ) : (
        <Animated.View style={[s.fabWrap, { transform: [{ translateY: floatY }] }]}>
          <Pressable
            style={({ pressed }) => [s.fab, pressed && { transform: [{ scale: 0.97 }] }]}
            onPress={() => setOpen(true)}
            accessibilityLabel="Open TripMate AI assistant"
          >
            <View style={s.fabLogo}><AssistantLogo size={30} /></View>
            <View>
              <Text style={s.fabTitle}>Ask TripMate AI</Text>
              <Text style={s.fabSub}>Places, weather, trips</Text>
            </View>
          </Pressable>
        </Animated.View>
      )}

      <Modal visible={open} transparent animationType="none" onRequestClose={() => close()} statusBarTranslucent>
        <View style={[s.overlay, wide && s.overlayWide]}>
          <Animated.View style={[StyleSheet.absoluteFill, s.backdrop, { opacity: anim }]}>
            <Pressable style={{ flex: 1 }} onPress={() => close()} accessibilityLabel="Close assistant" />
          </Animated.View>

          <Animated.View
            style={[
              wide ? s.card : s.sheet,
              { height: sheetH, opacity: wide ? anim : 1, transform: [{ translateY }, { scale }] },
            ]}
          >
            {!wide && <View style={s.handle} />}

            <View style={s.header}>
              <View style={s.headerLeft}>
                <AssistantLogo size={38} />
                <View>
                  <Text style={s.title}>TripMate AI</Text>
                  <View style={s.onlineRow}>
                    <View style={s.onlineDot} />
                    <Text style={s.sub}>Ready to help you travel</Text>
                  </View>
                </View>
              </View>
              <View style={s.headerRight}>
                <Pressable onPress={openFull} style={s.fullBtn} accessibilityLabel="Open the assistant full screen">
                  <Text style={s.fullIcon}>⤢</Text>
                  <Text style={s.fullText}>Full screen</Text>
                </Pressable>
                <Pressable onPress={() => close()} hitSlop={10} style={s.closeBtn} accessibilityLabel="Close assistant">
                  <Text style={s.x}>✕</Text>
                </Pressable>
              </View>
            </View>

            <View style={s.body}>
              <AssistantChat groupId={groupId} compact />
            </View>
          </Animated.View>
        </View>
      </Modal>
    </>
  );
}

const s = StyleSheet.create({
  fabWrap: { position: 'absolute', right: 18, bottom: 22 },
  fab: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    backgroundColor: '#0f172a', borderRadius: 999, paddingLeft: 6, paddingRight: 18, paddingVertical: 6,
    elevation: 8, shadowColor: '#0f766e', shadowOpacity: 0.35, shadowRadius: 14, shadowOffset: { width: 0, height: 6 },
    borderWidth: 1, borderColor: 'rgba(45,212,191,0.35)',
  },
  fabLogo: { width: 44, height: 44, borderRadius: 22, backgroundColor: '#134e4a', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  fabTitle: { color: '#fff', fontWeight: '800', fontSize: 14.5 },
  fabSub: { color: '#99f6e4', fontSize: 11.5, marginTop: 1 },

  pill: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    backgroundColor: '#0f766e', paddingLeft: 6, paddingRight: 12, paddingVertical: 5, borderRadius: 999,
  },
  pillText: { color: '#fff', fontWeight: '700', fontSize: 13 },

  overlay: { flex: 1, justifyContent: 'flex-end' },
  overlayWide: { alignItems: 'flex-end', padding: 24 },
  backdrop: { backgroundColor: 'rgba(15,23,42,0.5)' },
  sheet: {
    backgroundColor: '#f8fafc', borderTopLeftRadius: 28, borderTopRightRadius: 28, overflow: 'hidden',
    shadowColor: '#000', shadowOpacity: 0.2, shadowRadius: 20, elevation: 20,
  },
  card: {
    width: 420, backgroundColor: '#f8fafc', borderRadius: 24, overflow: 'hidden',
    shadowColor: '#000', shadowOpacity: 0.25, shadowRadius: 30, shadowOffset: { width: 0, height: 12 }, elevation: 20,
  },
  handle: { alignSelf: 'center', width: 44, height: 5, borderRadius: 3, backgroundColor: '#cbd5e1', marginTop: 10 },
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 16, paddingTop: 12, paddingBottom: 12,
    backgroundColor: '#fff', borderBottomWidth: 1, borderBottomColor: '#e2e8f0',
  },
  headerLeft: { flexDirection: 'row', alignItems: 'center', gap: 8, flexShrink: 1 },
  headerRight: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { fontSize: 17, fontWeight: '800', color: '#0f172a' },
  onlineRow: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 1 },
  onlineDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: '#22c55e' },
  sub: { fontSize: 12, color: '#64748b' },
  fullBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    backgroundColor: '#f0fdfa', borderWidth: 1, borderColor: '#99f6e4', borderRadius: 999, paddingHorizontal: 10, paddingVertical: 6,
  },
  fullIcon: { color: '#0f766e', fontSize: 14, fontWeight: '800' },
  fullText: { color: '#0f766e', fontSize: 12, fontWeight: '800' },
  closeBtn: { width: 32, height: 32, borderRadius: 16, backgroundColor: '#f1f5f9', alignItems: 'center', justifyContent: 'center' },
  x: { fontSize: 15, color: '#475569', fontWeight: '800' },
  body: { flex: 1, paddingHorizontal: 14, paddingBottom: Platform.OS === 'ios' ? 28 : 14 },
});