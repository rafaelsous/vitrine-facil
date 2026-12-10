import { useState } from "react";
import { Platform, Pressable, Text, View } from "react-native";
import DateTimePicker, { type DateTimePickerEvent } from "@react-native-community/datetimepicker";
import { CalendarDays } from "lucide-react-native";

import { Button } from "./Button";
import { getThemeColors } from "../theme";
import { useApp } from "../store/AppStore";

/** Data no padrão brasileiro: dd/MM/yyyy. */
export function formatDateBR(date: Date): string {
  const day = String(date.getDate()).padStart(2, "0");
  const month = String(date.getMonth() + 1).padStart(2, "0");
  return `${day}/${month}/${date.getFullYear()}`;
}

/**
 * Campo de data: mostra dd/MM/yyyy e abre o calendário nativo
 * (@react-native-community/datetimepicker) ao tocar. Só data, sem hora.
 */
export function DateField({
  label,
  value,
  onChange,
  placeholder = "Selecionar data",
  minimumDate,
  maximumDate,
}: Readonly<{
  label: string;
  value: Date | null;
  onChange: (date: Date | null) => void;
  placeholder?: string;
  minimumDate?: Date;
  maximumDate?: Date;
}>) {
  const { isDark } = useApp();
  const colors = getThemeColors(isDark);
  const [open, setOpen] = useState(false);

  const handleChange = (event: DateTimePickerEvent, selected?: Date) => {
    // No Android o calendário é um diálogo e fecha sozinho ao escolher.
    if (Platform.OS === "android") setOpen(false);
    if (event.type === "dismissed" || !selected) return;
    // Normaliza para o início do dia: o filtro compara só a data.
    onChange(new Date(selected.getFullYear(), selected.getMonth(), selected.getDate()));
  };

  return (
    <View className="flex-1">
      <Text className="mb-2 text-base font-semibold" style={{ color: colors.text }}>
        {label}
      </Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${value ? formatDateBR(value) : "não selecionada"}. Toque para abrir o calendário.`}
        onPress={() => setOpen(true)}
        className="min-h-[56px] flex-row items-center gap-2 rounded-2xl border px-4 py-3"
        style={{ backgroundColor: colors.surface, borderColor: colors.inputBorder }}
      >
        <CalendarDays color={colors.primaryText} size={20} />
        <Text className="text-base" style={{ color: value ? colors.text : colors.placeholder }}>
          {value ? formatDateBR(value) : placeholder}
        </Text>
      </Pressable>

      {open && (
        <View className="mt-2">
          <DateTimePicker
            value={value ?? new Date()}
            mode="date"
            display={Platform.OS === "ios" ? "inline" : "calendar"}
            locale="pt-BR"
            themeVariant={isDark ? "dark" : "light"}
            minimumDate={minimumDate}
            maximumDate={maximumDate}
            onChange={handleChange}
          />
          {Platform.OS === "ios" && (
            <View className="mt-2">
              <Button label="Confirmar data" onPress={() => setOpen(false)} secondary />
            </View>
          )}
        </View>
      )}
    </View>
  );
}
