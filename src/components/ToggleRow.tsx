import { Switch, Text, View } from "react-native";

import { getThemeColors } from "../theme";
import { useApp } from "../store/AppStore";

/**
 * Linha com interruptor (ligar/desligar), padrão único para opções
 * booleanas: rótulo, explicação curta e o Switch nativo, que já traz
 * acessibilidade e o gesto que a usuária conhece do aparelho.
 */
export function ToggleRow({
  label,
  detail,
  value,
  onValueChange,
  accessibilityLabel,
  disabled = false,
}: Readonly<{
  label: string;
  detail?: string;
  value: boolean;
  onValueChange: (value: boolean) => void;
  accessibilityLabel?: string;
  disabled?: boolean;
}>) {
  const { isDark } = useApp();
  const colors = getThemeColors(isDark);
  return (
    <View className="min-h-[56px] flex-row items-center gap-3 py-2">
      <View className="flex-1">
        <Text className="text-base font-semibold" style={{ color: colors.text }}>
          {label}
        </Text>
        {detail ? (
          <Text className="mt-0.5 text-sm" style={{ color: colors.muted }}>
            {detail}
          </Text>
        ) : null}
      </View>
      <Switch
        accessibilityLabel={accessibilityLabel ?? label}
        accessibilityState={{ checked: value, disabled }}
        disabled={disabled}
        value={value}
        onValueChange={onValueChange}
        trackColor={{ false: colors.inputBorder, true: colors.primary }}
        thumbColor={colors.onPrimary}
      />
    </View>
  );
}
