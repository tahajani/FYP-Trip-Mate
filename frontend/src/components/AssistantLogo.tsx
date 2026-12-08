// The assistant's round logo with a soft glow, a spinning light ring and a slow "breathing" scale.
// thinking = true makes the ring spin faster while the assistant is writing a reply.
import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Image, Platform, StyleSheet, View } from 'react-native';

const LOGO = require('../../assets/images/ai-logo.png');
const native = Platform.OS !== 'web';

type Props = { size?: number; thinking?: boolean; still?: boolean };

export default function AssistantLogo({ size = 40, thinking = false, still = false }: Props) {
  const spin = useRef(new Animated.Value(0)).current;
  const pulse = useRef(new Animated.Value(0)).current;
  const [reduceMotion, setReduceMotion] = useState(false);

  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then(setReduceMotion).catch(() => {});
  }, []);
  const animate = !still && !reduceMotion;

  useEffect(() => {
    if (!animate) return;
    spin.setValue(0);
    const loop = Animated.loop(
      Animated.timing(spin, { toValue: 1, duration: thinking ? 1100 : 4200, easing: Easing.linear, useNativeDriver: native })
    );
    loop.start();
    return () => loop.stop();
  }, [animate, thinking, spin]);

  useEffect(() => {
    if (!animate) return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 1400, easing: Easing.inOut(Easing.ease), useNativeDriver: native }),
        Animated.timing(pulse, { toValue: 0, duration: 1400, easing: Easing.inOut(Easing.ease), useNativeDriver: native }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [animate, pulse]);

  const rotate = spin.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] });
  const breathe = pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.05] });
  const glowScale = pulse.interpolate({ inputRange: [0, 1], outputRange: [0.92, 1.12] });
  const glowOpacity = pulse.interpolate({ inputRange: [0, 1], outputRange: [0.18, thinking ? 0.5 : 0.35] });

  const ring = size * 1.18;
  const glow = size * 1.3;
  const box = glow;

  return (
    <View style={{ width: box, height: box, alignItems: 'center', justifyContent: 'center' }} accessibilityLabel="TripMate assistant">
      {animate && (
        <>
          <Animated.View
            pointerEvents="none"
            style={[s.abs, { width: glow, height: glow, borderRadius: glow / 2, backgroundColor: '#8b5cf6', opacity: glowOpacity, transform: [{ scale: glowScale }] }]}
          />
          <Animated.View
            pointerEvents="none"
            style={[s.abs, {
              width: ring, height: ring, borderRadius: ring / 2, borderWidth: Math.max(1.5, size / 22),
              borderTopColor: '#22d3ee', borderRightColor: '#a855f7', borderBottomColor: 'transparent', borderLeftColor: 'transparent',
              transform: [{ rotate }],
            }]}
          />
        </>
      )}
      <Animated.Image
        source={LOGO}
        style={{ width: size, height: size, borderRadius: size / 2, transform: [{ scale: animate ? breathe : 1 }] }}
        resizeMode="cover"
      />
    </View>
  );
}

// a plain (not animated) logo for places that repeat many times, such as every message in the list
export function AssistantAvatar({ size = 28 }: { size?: number }) {
  return <Image source={LOGO} style={{ width: size, height: size, borderRadius: size / 2 }} resizeMode="cover" />;
}

const s = StyleSheet.create({
  abs: { position: 'absolute' },
});