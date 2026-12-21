import { ActivityIndicator, Pressable, Text } from "react-native";

import { getThemeColors } from "../theme";
import { useApp } from "../store/AppStore";

export function Button({
  label,
  onPress,
  secondary = false,
  destructive = false,
  disabled = false,
  loading = false,
  accessibilityLabel,
}: Readonly<{
  label: string;
  onPress: () => void;
  secondary?: boolean;
  destructive?: boolean;
  disabled?: boolean;
  loading?: boolean;
  accessibilityLabel?: string;
}>) {
  const { isDark } = useApp();
  const colors = getThemeColors(isDark);
  const isDisabled = disabled || loading;

  // Cores explícitas para o estado desabilitado (sem opacity sobre o
  // botão inteiro, que derrubava o contraste do texto para ~2,8:1) e
  // estilo como objeto: estilo em função do Pressable pode não ser
  // aplicado junto do NativeWind.
  let backgroundColor: string = colors.primary;
  let borderColor: string = colors.primary;
  let textColor: string = colors.onPrimary;
  if (destructive) {
    backgroundColor = colors.dangerBackground;
    borderColor = colors.dangerBackground;
    textColor = colors.onDanger;
  }
  if (secondary) {
    backgroundColor = colors.surface;
    borderColor = colors.primaryText;
    textColor = colors.primaryText;
  }
  if (isDisabled && !loading) {
    backgroundColor = colors.disabledBackground;
    borderColor = colors.border;
    textColor = colors.disabledText;
  }

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: isDisabled, busy: loading }}
      disabled={isDisabled}
      onPress={onPress}
      android_ripple={{ color: colors.selectedSurface }}
      className="min-h-[52px] flex-row items-center justify-center gap-2 rounded-full px-6 py-3"
      style={{ backgroundColor, borderColor, borderWidth: secondary ? 2 : 1 }}
    >
      {loading && <ActivityIndicator color={textColor} size="small" />}
      <Text className="shrink text-center text-base font-bold" style={{ color: textColor }}>
        {label}
      </Text>
    </Pressable>
  );
}
