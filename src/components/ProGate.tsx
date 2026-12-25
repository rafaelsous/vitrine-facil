import { useContext, useEffect, useState, type ReactNode } from "react";
import { Modal, Pressable, Text, View } from "react-native";
import { NavigationContext } from "@react-navigation/native";
import { StatusBar } from "expo-status-bar";
import { Check, Lock } from "lucide-react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { PRO_BENEFITS } from "../lib/plan";
import { bottomInsetPadding, dismissKeyboard } from "../lib/keyboard";
import { getThemeColors } from "../theme";
import { useApp } from "../store/AppStore";
import { Button } from "./Button";

/**
 * Gates visuais do plano Pro (aprovado 2026-12-25): o recurso fica
 * no lugar dele, marcado com selo — sem textão repetido em cada
 * tela. Tocar abre uma folha curta: ícone, nome, uma frase e os
 * benefícios em tópicos. Erro é para falha, não para plano.
 */
export type ProFeature = { title: string; phrase: string };

export function ProBadge() {
  const { isDark } = useApp();
  const colors = getThemeColors(isDark);
  return (
    <View
      accessibilityLabel="Recurso do plano Pro"
      className="shrink-0 flex-row items-center gap-1 rounded-full px-2 py-1"
      style={{ backgroundColor: colors.primary }}
    >
      <Lock color={colors.onPrimary} size={12} />
      <Text className="text-xs font-bold" style={{ color: colors.onPrimary }}>
        PRO
      </Text>
    </View>
  );
}

/** Folha curta do Pro + função para abrir. Renderizar `element` na raiz da tela. */
export function useProSheet() {
  const [feature, setFeature] = useState<ProFeature | null>(null);
  const navigation = useContext(NavigationContext);
  // Modal é do momento: sair da tela fecha e voltar não reabre.
  useEffect(() => {
    if (!navigation) return undefined;
    const offBlur = navigation.addListener("blur", () => setFeature(null));
    const offFocus = navigation.addListener("focus", () => setFeature(null));
    return () => {
      offBlur();
      offFocus();
    };
  }, [navigation]);
  const element = feature ? <ProSheet feature={feature} onClose={() => setFeature(null)} /> : null;
  return { showPro: (next: ProFeature) => setFeature(next), element };
}

function ProSheet({ feature, onClose }: Readonly<{ feature: ProFeature; onClose: () => void }>) {
  const { isDark } = useApp();
  const colors = getThemeColors(isDark);
  const insets = useSafeAreaInsets();
  const close = () => {
    dismissKeyboard();
    onClose();
  };
  return (
    <Modal
      transparent
      visible
      animationType="slide"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={close}
    >
      {/* Overlay escuro até o topo: ícones claros e legíveis. */}
      <StatusBar style="light" />
      <Pressable
        accessibilityLabel="Fechar"
        onPress={close}
        style={{ flex: 1, backgroundColor: "rgba(2,6,23,0.55)", justifyContent: "flex-end" }}
      >
        <Pressable
          accessibilityViewIsModal
          onPress={() => undefined}
          className="w-full rounded-t-3xl px-5 pt-5"
          style={{
            backgroundColor: colors.surface,
            paddingBottom: bottomInsetPadding(insets.bottom, 16) + 8,
          }}
        >
          <View
            className="mb-3 h-1.5 w-12 self-center rounded-full"
            style={{ backgroundColor: colors.border }}
          />
          <View className="flex-row items-center gap-3">
            <View
              className="h-11 w-11 shrink-0 items-center justify-center rounded-full"
              style={{ backgroundColor: colors.primary }}
            >
              <Lock color={colors.onPrimary} size={22} />
            </View>
            <View className="min-w-0 flex-1">
              <Text
                accessibilityRole="header"
                className="text-xl font-bold"
                style={{ color: colors.text }}
              >
                {feature.title}
              </Text>
              <Text className="text-base" style={{ color: colors.muted }}>
                {feature.phrase}
              </Text>
            </View>
            <ProBadge />
          </View>
          <View className="my-4 gap-2">
            {PRO_BENEFITS.map((benefit) => (
              <View key={benefit} className="flex-row items-center gap-2">
                <Check color={colors.success} size={18} />
                <Text className="flex-1 text-base" style={{ color: colors.text }}>
                  {benefit}
                </Text>
              </View>
            ))}
          </View>
          <Button label="Entendi" onPress={close} />
        </Pressable>
      </Pressable>
    </Modal>
  );
}

/**
 * Botão com aparência desativada + selo Pro. Tocar não é erro: abre
 * a folha curta explicando o plano.
 */
export function ProLockedButton({
  label,
  feature,
  onPress,
}: Readonly<{ label: string; feature: ProFeature; onPress: (feature: ProFeature) => void }>) {
  const { isDark } = useApp();
  const colors = getThemeColors(isDark);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${label}. Recurso do plano Pro.`}
      accessibilityHint="Toque para ver o que o plano Pro libera"
      onPress={() => onPress(feature)}
      android_ripple={{ color: colors.selectedSurface }}
      className="min-h-[52px] flex-row items-center justify-center gap-2 rounded-full px-4 py-3"
      style={{
        backgroundColor: colors.disabledBackground,
        borderColor: colors.border,
        borderWidth: 2,
      }}
    >
      <Text
        className="shrink text-base font-bold"
        style={{ color: colors.disabledText }}
        numberOfLines={1}
      >
        {label}
      </Text>
      <ProBadge />
    </Pressable>
  );
}

/** Linha travada no lugar do recurso: nome + selo, toque abre a folha. */
export function ProLockedRow({
  title,
  feature,
  onPress,
}: Readonly<{ title: string; feature: ProFeature; onPress: (feature: ProFeature) => void }>) {
  const { isDark } = useApp();
  const colors = getThemeColors(isDark);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${title}. Recurso do plano Pro.`}
      accessibilityHint="Toque para ver o que o plano Pro libera"
      onPress={() => onPress(feature)}
      android_ripple={{ color: colors.selectedSurface }}
      className="min-h-[52px] flex-row items-center gap-2 rounded-2xl border px-4 py-3"
      style={{ backgroundColor: colors.surface, borderColor: colors.border }}
    >
      <Text className="flex-1 text-base font-semibold" style={{ color: colors.muted }}>
        {title}
      </Text>
      <ProBadge />
    </Pressable>
  );
}

/** Barrinha discreta de limite do gratuito: "14 de 20 produtos". */
export function LimitBar({
  used,
  limit,
  label,
}: Readonly<{ used: number; limit: number; label: string }>) {
  const { isDark } = useApp();
  const colors = getThemeColors(isDark);
  const ratio = limit > 0 ? Math.min(1, used / limit) : 1;
  return (
    <View accessibilityLabel={`${used} de ${limit} ${label} do plano gratuito`}>
      <View className="flex-row items-center justify-between gap-2">
        <Text className="text-sm" style={{ color: colors.muted }}>
          {used} de {limit} {label}
        </Text>
        <ProBadge />
      </View>
      <View
        className="mt-1 h-2 overflow-hidden rounded-full"
        style={{ backgroundColor: colors.disabledBackground }}
      >
        <View
          className="h-2 rounded-full"
          style={{
            backgroundColor: ratio >= 1 ? colors.warning : colors.primary,
            width: `${Math.round(ratio * 100)}%`,
          }}
        />
      </View>
    </View>
  );
}

/** Valor borrado: mostra que há um número ali, sem revelar. */
export function BlurredValue({ children }: Readonly<{ children?: ReactNode }>) {
  return (
    <Text accessibilityLabel="Valor do plano Pro" style={{ opacity: 0.45, letterSpacing: 2 }}>
      {children ?? "R$ ••••"}
    </Text>
  );
}
