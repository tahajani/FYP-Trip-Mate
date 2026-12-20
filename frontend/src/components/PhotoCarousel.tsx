// Swipeable photo slider used by the login, sign-up and home screens.
// - swipe left / right (on the web also the arrow buttons), snaps to one photo at a time
// - moves to the next photo by itself every few seconds; stops for a while after the user swipes
// - the photo moves a little slower than the slide (parallax) and the active dot grows
// `overlay` is drawn on top of every slide and does not move (for example the logo and a sign-out button).
import { ReactNode, useEffect, useRef, useState } from 'react';
import {
  Animated, ImageSourcePropType, LayoutChangeEvent, NativeScrollEvent, NativeSyntheticEvent,
  Platform, Pressable, StyleProp, StyleSheet, Text, View, ViewStyle,
} from 'react-native';

export type Slide = { key: string; image: ImageSourcePropType; content?: ReactNode };

type Props = {
  slides: Slide[];
  height: number;
  initialIndex?: number;
  autoPlayMs?: number; // 0 turns auto play off
  overlay?: ReactNode;
  shade?: string; // dark layer over the photo so white text stays readable
  dotsBottom?: number;
  style?: StyleProp<ViewStyle>;
  onIndexChange?: (index: number) => void;
};

const PAUSE_AFTER_TOUCH_MS = 8000;

export default function PhotoCarousel({
  slides, height, initialIndex = 0, autoPlayMs = 4500, overlay, shade = 'rgba(15,23,42,0.42)',
  dotsBottom = 16, style, onIndexChange,
}: Props) {
  const [width, setWidth] = useState(0);
  const [index, setIndex] = useState(Math.min(initialIndex, Math.max(0, slides.length - 1)));
  const scrollX = useRef(new Animated.Value(0)).current;
  const ref = useRef<any>(null);
  const pausedUntil = useRef(0);
  const indexRef = useRef(index);
  indexRef.current = index;

  const goTo = (i: number, animated = true) => {
    if (!width || !slides.length) return;
    const next = (i + slides.length) % slides.length;
    ref.current?.scrollTo({ x: next * width, animated });
    setIndex(next);
    onIndexChange?.(next);
  };

  // first layout: jump to the starting photo without animation
  const onLayout = (e: LayoutChangeEvent) => {
    const w = Math.round(e.nativeEvent.layout.width);
    if (w && w !== width) setWidth(w);
  };
  useEffect(() => {
    if (!width) return;
    const t = setTimeout(() => ref.current?.scrollTo({ x: indexRef.current * width, animated: false }), 0);
    return () => clearTimeout(t);
  }, [width]);

  // auto play
  useEffect(() => {
    if (!autoPlayMs || slides.length < 2 || !width) return;
    const t = setInterval(() => {
      if (Date.now() < pausedUntil.current) return;
      goTo(indexRef.current + 1);
    }, autoPlayMs);
    return () => clearInterval(t);
  }, [autoPlayMs, slides.length, width]);

  const pause = () => { pausedUntil.current = Date.now() + PAUSE_AFTER_TOUCH_MS; };

  const onMomentumEnd = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (!width) return;
    const i = Math.round(e.nativeEvent.contentOffset.x / width);
    if (i !== indexRef.current) {
      setIndex(i);
      onIndexChange?.(i);
    }
  };

  // the web has no momentum event for trackpad scrolling, so the index is also read while scrolling
  const onScroll = Animated.event([{ nativeEvent: { contentOffset: { x: scrollX } } }], {
    useNativeDriver: false,
    listener: Platform.OS === 'web'
      ? (e: NativeSyntheticEvent<NativeScrollEvent>) => {
          if (!width) return;
          const i = Math.round(e.nativeEvent.contentOffset.x / width);
          if (i !== indexRef.current && i >= 0 && i < slides.length) {
            setIndex(i);
            onIndexChange?.(i);
          }
        }
      : undefined,
  });

  return (
    <View style={[s.wrap, { height }, style]} onLayout={onLayout}>
      {width > 0 && (
        <Animated.ScrollView
          ref={ref}
          horizontal
          pagingEnabled
          snapToInterval={width}
          decelerationRate="fast"
          disableIntervalMomentum
          showsHorizontalScrollIndicator={false}
          scrollEventThrottle={16}
          onScroll={onScroll}
          onScrollBeginDrag={pause}
          onTouchStart={pause}
          onMomentumScrollEnd={onMomentumEnd}
          style={StyleSheet.absoluteFill}
        >
          {slides.map((slide, i) => {
            const range = [(i - 1) * width, i * width, (i + 1) * width];
            const translateX = scrollX.interpolate({ inputRange: range, outputRange: [-width * 0.18, 0, width * 0.18], extrapolate: 'clamp' });
            const scale = scrollX.interpolate({ inputRange: range, outputRange: [1.12, 1.02, 1.12], extrapolate: 'clamp' });
            return (
              <View key={slide.key} style={{ width, height, overflow: 'hidden' }}>
                <Animated.Image
                  source={slide.image}
                  resizeMode="cover"
                  style={[s.photo, { width: width * 1.4, left: -width * 0.2, height, transform: [{ translateX }, { scale }] }]}
                />
                <View style={[StyleSheet.absoluteFill, { backgroundColor: shade }]} />
                <View style={s.fadeBottom} />
                {slide.content ? <View style={s.content}>{slide.content}</View> : null}
              </View>
            );
          })}
        </Animated.ScrollView>
      )}

      {overlay ? <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>{overlay}</View> : null}

      {slides.length > 1 && width > 0 && (
        <View pointerEvents="box-none" style={[s.dots, { bottom: dotsBottom }]}>
          {slides.map((slide, i) => {
            const range = [(i - 1) * width, i * width, (i + 1) * width];
            const w = scrollX.interpolate({ inputRange: range, outputRange: [8, 24, 8], extrapolate: 'clamp' });
            const opacity = scrollX.interpolate({ inputRange: range, outputRange: [0.5, 1, 0.5], extrapolate: 'clamp' });
            return (
              <Pressable key={slide.key} hitSlop={6} onPress={() => { pause(); goTo(i); }} accessibilityLabel={`Photo ${i + 1} of ${slides.length}`}>
                <Animated.View style={[s.dot, { width: w, opacity }]} />
              </Pressable>
            );
          })}
        </View>
      )}

      {Platform.OS === 'web' && slides.length > 1 && width > 0 && (
        <>
          <Pressable style={[s.arrow, { left: 12 }]} onPress={() => { pause(); goTo(index - 1); }} accessibilityLabel="Previous photo">
            <Text style={s.arrowText}>‹</Text>
          </Pressable>
          <Pressable style={[s.arrow, { right: 12 }]} onPress={() => { pause(); goTo(index + 1); }} accessibilityLabel="Next photo">
            <Text style={s.arrowText}>›</Text>
          </Pressable>
        </>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { alignSelf: 'stretch', overflow: 'hidden', backgroundColor: '#0f172a' },
  photo: { position: 'absolute', top: 0 },
  fadeBottom: { position: 'absolute', left: 0, right: 0, bottom: 0, height: '45%', backgroundColor: 'rgba(15,23,42,0.28)' },
  content: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
  dots: { position: 'absolute', left: 0, right: 0, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 6 },
  dot: { height: 8, borderRadius: 4, backgroundColor: '#fff' },
  arrow: {
    position: 'absolute', top: '50%', marginTop: -20, width: 40, height: 40, borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.22)', alignItems: 'center', justifyContent: 'center',
  },
  arrowText: { color: '#fff', fontSize: 28, fontWeight: '700', lineHeight: 30, marginTop: -3 },
});