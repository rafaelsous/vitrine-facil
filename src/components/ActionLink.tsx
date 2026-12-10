import { Pressable, Text } from "react-native";

import { getThemeColors } from "../theme";
import { useApp } from "../store/AppStore";

/** Ação secundária de lista (Editar/Excluir) com alvo de toque de 44px. */
export function ActionLink({
  label,
  accessibilityLabel,
  onPress,
  tone = "primary",
}: Readonly<{
  label: string;
  accessibilityLabel: string;
  onPress: () => void;
  tone?: "primary" | "danger";
}>) {
  const { isDark } = useApp();
  const colors = getThemeColors(isDark);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      hitSlop={4}
      onPress={onPress}
      className="min-h-[44px] justify-center rounded-xl px-2"
      android_ripple={{ color: colors.selectedSurface }}
    >
      <Text
        className="text-base font-semibold"
        style={{ color: tone === "danger" ? colors.danger : colors.primaryText }}
      >
        {label}
      </Text>
    </Pressable>
  );
}
