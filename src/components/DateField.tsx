import { useState } from "react";
import { Modal, Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { CalendarDays, ChevronLeft, ChevronRight, X } from "lucide-react-native";

import {
  WEEKDAY_LABELS_PT,
  addMonths,
  compareDays,
  fullDateLabel,
  isDayDisabled,
  isSameDay,
  monthGrid,
  monthTitle,
  startOfDay,
  todayStart,
  type CalendarCell,
} from "../lib/calendar";
import { getThemeColors, type ThemeColors } from "../theme";
import { useApp } from "../store/AppStore";
import { ActionButtonPair } from "./Button";
import { dismissKeyboard, bottomInsetPadding } from "../lib/keyboard";
import { ToastViewport } from "./Toast";

/** Data no padrão brasileiro: dd/MM/yyyy. */
export function formatDateBR(date: Date): string {
  const day = String(date.getDate()).padStart(2, "0");
  const month = String(date.getMonth() + 1).padStart(2, "0");
  return `${day}/${month}/${date.getFullYear()}`;
}

type CalendarSheetProps = {
  visible: boolean;
  label: string;
  value: Date | null;
  minimumDate?: Date;
  maximumDate?: Date;
  isDark: boolean;
  onSelect: (date: Date) => void;
  onClose: () => void;
};

/** Mês inicial ao abrir: o da data escolhida, ou hoje dentro dos limites. */
function initialMonth(props: CalendarSheetProps): { year: number; month: number } {
  let base = props.value ?? todayStart();
  if (props.minimumDate && compareDays(base, props.minimumDate) < 0) base = props.minimumDate;
  if (props.maximumDate && compareDays(base, props.maximumDate) > 0) base = props.maximumDate;
  // Vencimento antigo já vencido em edição: abre no mês dele para a
  // usuária ver a data atual, mesmo fora do intervalo selecionável.
  if (props.value) base = props.value;
  return { year: base.getFullYear(), month: base.getMonth() };
}

type DayState = { selected: boolean; isToday: boolean; disabled: boolean; inMonth: boolean };

function dayTextColor(state: DayState, colors: ThemeColors): string {
  if (state.selected) return colors.onPrimary;
  if (state.disabled) return colors.disabledText;
  if (!state.inMonth) return colors.muted;
  if (state.isToday) return colors.primaryText;
  return colors.text;
}

function dayFontWeight(state: DayState): "800" | "600" | "400" {
  if (state.selected || state.isToday) return "800";
  return state.inMonth ? "600" : "400";
}

function dayLabelSuffix(state: DayState): string {
  const suffixes = [
    state.isToday ? "hoje" : null,
    state.selected ? "selecionado" : null,
    state.disabled ? "indisponível" : null,
  ].filter(Boolean);
  return suffixes.length ? ", " + suffixes.join(", ") : "";
}

function DayCell({
  cell,
  selected,
  isToday,
  disabled,
  colors,
  onSelect,
}: Readonly<{
  cell: CalendarCell;
  selected: boolean;
  isToday: boolean;
  disabled: boolean;
  colors: ThemeColors;
  onSelect: (date: Date) => void;
}>) {
  const state: DayState = { selected, isToday, disabled, inMonth: cell.inMonth };
  const textColor = dayTextColor(state, colors);
  const suffix = dayLabelSuffix(state);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={fullDateLabel(cell.date) + suffix}
      accessibilityState={{ disabled, selected }}
      disabled={disabled}
      onPress={() => onSelect(startOfDay(cell.date))}
      android_ripple={{ color: colors.selectedSurface, borderless: true }}
      style={{
        width: "14.28%",
        minHeight: 52,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <View
        style={{
          width: 44,
          height: 44,
          borderRadius: 22,
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: selected ? colors.primary : "transparent",
          borderWidth: isToday && !selected ? 2 : 0,
          borderColor: colors.primaryText,
          opacity: disabled ? 0.45 : 1,
          shadowColor: selected ? colors.primary : "transparent",
          shadowOffset: { width: 0, height: 3 },
          shadowOpacity: selected ? 0.35 : 0,
          shadowRadius: 6,
          elevation: selected ? 4 : 0,
        }}
      >
        <Text
          className="text-base"
          style={{
            color: textColor,
            fontWeight: dayFontWeight(state),
          }}
        >
          {cell.date.getDate()}
        </Text>
        {isToday ? (
          <View
            style={{
              width: 5,
              height: 5,
              borderRadius: 3,
              marginTop: 1,
              backgroundColor: selected ? colors.onPrimary : colors.primaryText,
            }}
          />
        ) : null}
      </View>
    </Pressable>
  );
}

/**
 * Calendário próprio do app (sem biblioteca nativa): folha na raiz,
 * dentro do próprio Modal — nunca dentro do card/formulário que o
 * chamou, para não ser cortado pela lista nem pelo teclado. Segue o
 * tema claro/escuro, em português, com hoje destacado, seleção
 * visível e dias fora do intervalo desabilitados.
 */
function CalendarSheet(props: Readonly<CalendarSheetProps>) {
  const colors = getThemeColors(props.isDark);
  const insets = useSafeAreaInsets();
  const today = todayStart();
  const [visibleMonth, setVisibleMonth] = useState(() => initialMonth(props));
  // Cada abertura volta ao mês da data escolhida (ou de hoje).
  const [wasVisible, setWasVisible] = useState(props.visible);
  if (props.visible !== wasVisible) {
    setWasVisible(props.visible);
    if (props.visible) setVisibleMonth(initialMonth(props));
  }
  const { year, month } = visibleMonth;
  const weeks = monthGrid(year, month);
  // Navegação só até onde ainda existe dia selecionável.
  const prev = addMonths(year, month, -1);
  const next = addMonths(year, month, 1);
  const canGoPrev =
    !props.minimumDate ||
    compareDays(new Date(prev.year, prev.month + 1, 0), props.minimumDate) >= 0;
  const canGoNext =
    !props.maximumDate || compareDays(new Date(next.year, next.month, 1), props.maximumDate) <= 0;
  const todayDisabled = isDayDisabled(today, props.minimumDate, props.maximumDate);

  const navButton = (direction: -1 | 1, enabled: boolean) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={direction < 0 ? "Mês anterior" : "Próximo mês"}
      accessibilityState={{ disabled: !enabled }}
      disabled={!enabled}
      onPress={() => setVisibleMonth(addMonths(year, month, direction))}
      className="min-h-[48px] min-w-[48px] items-center justify-center rounded-full"
      style={{
        backgroundColor: colors.selectedSurface,
        opacity: enabled ? 1 : 0.4,
      }}
    >
      {direction < 0 ? (
        <ChevronLeft color={colors.primaryText} size={24} />
      ) : (
        <ChevronRight color={colors.primaryText} size={24} />
      )}
    </Pressable>
  );

  return (
    <Modal
      visible={props.visible}
      transparent
      animationType="slide"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={props.onClose}
    >
      <StatusBar style="light" />
      <View
        style={{ flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(2, 6, 23, 0.55)" }}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Fechar calendário"
          onPress={props.onClose}
          style={{ flex: 1 }}
        />
        <View
          testID="app-calendar"
          style={{
            backgroundColor: colors.surface,
            borderTopLeftRadius: 32,
            borderTopRightRadius: 32,
            borderWidth: 1,
            borderColor: colors.border,
            paddingHorizontal: 20,
            paddingTop: 10,
            paddingBottom: bottomInsetPadding(insets.bottom, 18),
            shadowColor: "#000",
            shadowOffset: { width: 0, height: -6 },
            shadowOpacity: 0.22,
            shadowRadius: 16,
            elevation: 16,
          }}
        >
          <View
            style={{
              alignSelf: "center",
              width: 44,
              height: 5,
              borderRadius: 3,
              backgroundColor: colors.border,
              marginBottom: 14,
            }}
          />
          <View className="mb-1 flex-row items-start justify-between gap-3">
            <View className="flex-1">
              <Text
                accessibilityRole="header"
                className="text-sm font-bold uppercase"
                style={{ color: colors.primaryText, letterSpacing: 1 }}
              >
                {props.label}
              </Text>
              <Text className="mt-1 text-xl font-bold" style={{ color: colors.text }}>
                {props.value ? fullDateLabel(props.value) : "Escolha um dia"}
              </Text>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Fechar calendário"
              onPress={props.onClose}
              className="min-h-[48px] min-w-[48px] items-center justify-center rounded-full"
              style={{ backgroundColor: colors.selectedSurface }}
            >
              <X color={colors.primaryText} size={22} />
            </Pressable>
          </View>
          <View className="mt-3 flex-row items-center justify-between">
            {navButton(-1, canGoPrev)}
            <Text
              accessibilityLabel={monthTitle(year, month)}
              className="flex-1 text-center text-xl font-bold capitalize"
              style={{ color: colors.text }}
            >
              {monthTitle(year, month)}
            </Text>
            {navButton(1, canGoNext)}
          </View>
          <View className="mb-1 mt-3 flex-row border-b pb-2" style={{ borderColor: colors.border }}>
            {WEEKDAY_LABELS_PT.map((weekday) => (
              <Text
                key={weekday}
                className="text-center text-sm font-bold uppercase"
                style={{ width: "14.28%", color: colors.muted, letterSpacing: 0.5 }}
              >
                {weekday}
              </Text>
            ))}
          </View>
          {weeks.map((week) => (
            <View key={week[0].date.toISOString()} className="flex-row">
              {week.map((cell) => (
                <DayCell
                  key={cell.date.toISOString()}
                  cell={cell}
                  selected={props.value ? isSameDay(cell.date, props.value) : false}
                  isToday={isSameDay(cell.date, today)}
                  disabled={isDayDisabled(cell.date, props.minimumDate, props.maximumDate)}
                  colors={colors}
                  onSelect={props.onSelect}
                />
              ))}
            </View>
          ))}
          <View className="mt-4">
            <ActionButtonPair
              primary={{
                label: "Hoje",
                disabled: todayDisabled,
                onPress: () => props.onSelect(today),
              }}
              secondary={{ label: "Cancelar", onPress: props.onClose }}
            />
          </View>
        </View>
      </View>
      {/* Toast dentro do modal: o da raiz fica atrás da janela nativa. */}
      <ToastViewport isDark={props.isDark} />
    </Modal>
  );
}

/**
 * Campo de data: mostra dd/MM/yyyy e abre o calendário próprio do app
 * ao tocar. Só data, sem hora. `minimumDate`/`maximumDate` desabilitam
 * os dias fora do intervalo (ex.: venda sem futuro, vencimento sem
 * passado, período do Financeiro).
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

  return (
    <View className="flex-1">
      <Text className="mb-2 text-base font-semibold" style={{ color: colors.text }}>
        {label}
      </Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${value ? formatDateBR(value) : "não selecionada"}. Toque para abrir o calendário.`}
        onPress={() => {
          // Fecha o teclado antes da folha: ao voltar, o foco não
          // retorna ao campo anterior reabrindo o teclado.
          dismissKeyboard();
          setOpen(true);
        }}
        className="min-h-[56px] flex-row items-center gap-2 rounded-3xl border px-4 py-3"
        style={{ backgroundColor: colors.surface, borderColor: colors.inputBorder }}
      >
        <CalendarDays color={colors.primaryText} size={20} />
        <Text className="text-base" style={{ color: value ? colors.text : colors.placeholder }}>
          {value ? formatDateBR(value) : placeholder}
        </Text>
      </Pressable>
      <CalendarSheet
        visible={open}
        label={label}
        value={value}
        minimumDate={minimumDate}
        maximumDate={maximumDate}
        isDark={isDark}
        onSelect={(date) => {
          onChange(date);
          setOpen(false);
        }}
        onClose={() => setOpen(false)}
      />
    </View>
  );
}
