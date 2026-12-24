import { Pressable, Text } from "react-native";

import { getThemeColors } from "../theme";
import { useApp } from "../store/AppStore";

/** Ação secundária de lista (Editar/Excluir) com alvo de toque de 44px. */
export function ActionLink({
  label,
  accessibilityLabel,
  onPress,
  tone = "primary",
  disabled = false,
  disabledReason,
}: Readonly<{
  label: string;
  accessibilityLabel: string;
  onPress: () => void;
  tone?: "primary" | "danger";
  disabled?: boolean;
  /** Motivo na dica acessível; o texto visível fica junto da lista. */
  disabledReason?: string;
}>) {
  const { isDark } = useApp();
  const colors = getThemeColors(isDark);
  let textColor: string = tone === "danger" ? colors.danger : colors.primaryText;
  if (disabled) textColor = colors.disabledText;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={disabled ? disabledReason : undefined}
      accessibilityState={{ disabled }}
      disabled={disabled}
      hitSlop={4}
      onPress={onPress}
      className="min-h-[44px] justify-center rounded-xl px-2"
      android_ripple={{ color: colors.selectedSurface }}
    >
      <Text className="text-base font-semibold" style={{ color: textColor }}>
        {label}
      </Text>
    </Pressable>
  );
}
