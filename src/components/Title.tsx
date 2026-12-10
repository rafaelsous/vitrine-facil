import { Text, View } from "react-native";

import { getThemeColors } from "../theme";
import { useApp } from "../store/AppStore";

export function Title({
  children,
  subtitle,
}: Readonly<{ children: React.ReactNode; subtitle?: string }>) {
  const { isDark } = useApp();
  const colors = getThemeColors(isDark);
  return (
    <View className="mb-5 mt-4">
      <Text
        accessibilityRole="header"
        className="text-3xl font-bold tracking-tight"
        style={{ color: colors.text }}
      >
        {children}
      </Text>
      {subtitle ? (
        <Text className="mt-1 text-base leading-6" style={{ color: colors.muted }}>
          {subtitle}
        </Text>
      ) : null}
    </View>
  );
}
