import { View } from "react-native";

import { getThemeColors } from "../theme";
import { useApp } from "../store/AppStore";

export function Card({
  children,
  className = "",
  tone = "surface",
}: Readonly<{
  children: React.ReactNode;
  className?: string;
  tone?: "surface" | "primary";
}>) {
  const { isDark } = useApp();
  const colors = getThemeColors(isDark);
  const isPrimary = tone === "primary";
  return (
    <View
      className={`rounded-3xl border p-4 ${className}`}
      style={{
        backgroundColor: isPrimary ? colors.primary : colors.surface,
        borderColor: isPrimary ? colors.primary : colors.border,
      }}
    >
      {children}
    </View>
  );
}
