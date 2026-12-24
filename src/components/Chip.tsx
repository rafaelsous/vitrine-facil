import { useState } from "react";
import { Pressable, Text } from "react-native";
import { Check } from "lucide-react-native";

import { getThemeColors } from "../theme";
import { useApp } from "../store/AppStore";

function chipOpacity(disabled: boolean, pressed: boolean): number {
  if (disabled) return 0.55;
  return pressed ? 0.82 : 1;
}

export function Chip({
  label,
  selected,
  onPress,
  disabled = false,
}: Readonly<{ label: string; selected: boolean; onPress: () => void; disabled?: boolean }>) {
  const { isDark } = useApp();
  const colors = getThemeColors(isDark);
  const [pressed, setPressed] = useState(false);
  // Estilo como objeto (não função): com NativeWind, o estilo em função
  // do Pressable pode não ser aplicado e a seleção fica invisível.
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected, disabled }}
      disabled={disabled}
      onPress={onPress}
      onPressIn={() => setPressed(true)}
      onPressOut={() => setPressed(false)}
      className="mr-2 min-h-[44px] flex-row items-center justify-center gap-1 rounded-full px-4 py-2"
      style={{
        backgroundColor: selected ? colors.primary : colors.surface,
        borderColor: selected ? colors.primary : colors.inputBorder,
        borderWidth: selected ? 2 : 1,
        opacity: chipOpacity(disabled, pressed),
      }}
    >
      {selected && <Check color={colors.onPrimary} size={16} />}
      <Text
        className="text-base"
        style={{
          color: selected ? colors.onPrimary : colors.text,
          fontWeight: selected ? "700" : "600",
        }}
      >
        {label}
      </Text>
    </Pressable>
  );
}
