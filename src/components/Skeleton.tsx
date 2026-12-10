import { useEffect, useState } from "react";
import { AccessibilityInfo, Animated, View } from "react-native";

import { getThemeColors } from "../theme";

export function Skeleton({
  className = "",
  isDark,
}: Readonly<{
  className?: string;
  isDark: boolean;
}>) {
  const [opacity] = useState(() => new Animated.Value(0.55));
  const colors = getThemeColors(isDark);

  useEffect(() => {
    let animation: Animated.CompositeAnimation | undefined;
    let cancelled = false;
    void AccessibilityInfo.isReduceMotionEnabled().then((reduceMotion) => {
      if (cancelled || reduceMotion) return;
      animation = Animated.loop(
        Animated.sequence([
          Animated.timing(opacity, { toValue: 0.95, duration: 650, useNativeDriver: true }),
          Animated.timing(opacity, { toValue: 0.55, duration: 650, useNativeDriver: true }),
        ]),
      );
      animation.start();
    });
    return () => {
      cancelled = true;
      animation?.stop();
    };
  }, [opacity]);

  return (
    <Animated.View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      className={`rounded-xl ${className}`}
      style={{ opacity, backgroundColor: colors.skeleton }}
    />
  );
}

export function SkeletonCard({ isDark }: Readonly<{ isDark: boolean }>) {
  const colors = getThemeColors(isDark);
  return (
    <View
      className="mb-4 rounded-3xl border p-4"
      style={{ backgroundColor: colors.surface, borderColor: colors.border }}
    >
      <Skeleton isDark={isDark} className="h-5 w-2/3" />
      <Skeleton isDark={isDark} className="mt-3 h-4 w-1/2" />
      <Skeleton isDark={isDark} className="mt-5 h-4 w-1/4" />
    </View>
  );
}

export function ListSkeleton({
  count = 5,
  isDark,
}: Readonly<{
  count?: number;
  isDark: boolean;
}>) {
  return (
    <View accessibilityLabel="Carregando conteúdo">
      {Array.from({ length: count }, (_, index) => (
        <SkeletonCard key={index} isDark={isDark} />
      ))}
    </View>
  );
}
