import { ActivityIndicator, Pressable, Text, View } from "react-native";
import { CloudOff } from "lucide-react-native";

import { getThemeColors } from "../theme";
import { useApp } from "../store/AppStore";

/** Motivo curto e legível das ações que só funcionam online. */
export const OFFLINE_DISABLED_REASON = "Precisa de conexão";

/** Motivo offline pronto para disabledReason (undefined quando online). */
export function offlineReason(offline: boolean): string | undefined {
  return offline ? OFFLINE_DISABLED_REASON : undefined;
}

/**
 * Explicação visível de ação desabilitada offline. Botão cinza sem
 * motivo deixa a usuária sem saber se é defeito ou falta de internet:
 * o motivo fica escrito junto da ação, não só no leitor de tela.
 */
export function OfflineHint({ text = OFFLINE_DISABLED_REASON }: Readonly<{ text?: string }>) {
  const { isDark } = useApp();
  const colors = getThemeColors(isDark);
  return (
    <View
      accessibilityLiveRegion="polite"
      className="mb-3 flex-row items-center justify-center gap-2"
    >
      <CloudOff color={colors.warning} size={18} />
      <Text className="text-sm font-semibold" style={{ color: colors.warning }}>
        {text}
      </Text>
    </View>
  );
}

export function Button({
  label,
  onPress,
  secondary = false,
  destructive = false,
  disabled = false,
  loading = false,
  accessibilityLabel,
  disabledReason,
  showDisabledReason = true,
}: Readonly<{
  label: string;
  onPress: () => void;
  secondary?: boolean;
  destructive?: boolean;
  disabled?: boolean;
  loading?: boolean;
  accessibilityLabel?: string;
  /** Motivo visível + dica acessível quando desabilitado (ex.: offline). */
  disabledReason?: string;
  /** Par de ações mostra um motivo só abaixo dos dois botões. */
  showDisabledReason?: boolean;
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
    // Secundário destrutivo (ex.: Excluir ao lado de Editar): contorno
    // e texto na cor de perigo sobre a superfície, sem o fundo cheio
    // que competiria com a ação primária ao lado.
    backgroundColor = colors.surface;
    borderColor = destructive ? colors.danger : colors.primaryText;
    textColor = destructive ? colors.danger : colors.primaryText;
  }
  if (isDisabled && !loading) {
    backgroundColor = colors.disabledBackground;
    borderColor = colors.border;
    textColor = colors.disabledText;
  }

  const button = (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityHint={isDisabled ? disabledReason : undefined}
      accessibilityState={{ disabled: isDisabled, busy: loading }}
      disabled={isDisabled}
      onPress={onPress}
      android_ripple={{ color: colors.selectedSurface }}
      className="min-h-[52px] flex-row items-center justify-center gap-2 rounded-full px-4 py-3"
      style={{ backgroundColor, borderColor, borderWidth: secondary ? 2 : 1 }}
    >
      {loading && <ActivityIndicator color={textColor} size="small" />}
      <Text
        className="shrink text-center text-base font-bold"
        style={{ color: textColor }}
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.8}
      >
        {label}
      </Text>
    </Pressable>
  );
  if (!isDisabled || !disabledReason || !showDisabledReason) return button;
  return (
    <View>
      {button}
      <View className="mt-2">
        <OfflineHint text={disabledReason} />
      </View>
    </View>
  );
}

type PairAction = {
  label: string;
  accessibilityLabel?: string;
  onPress: () => void;
  destructive?: boolean;
  disabled?: boolean;
  loading?: boolean;
  disabledReason?: string;
};

/**
 * Par de ações de confirmação, padrão único do app (2026-12-23):
 * sempre lado a lado — primária à esquerda, um pouco mais larga, e
 * secundária (Cancelar/Voltar/Excluir) à direita — nunca empilhados,
 * ganhando altura de tela em formulários, modais e confirmações.
 * Rótulo visível curto quando o completo não cabe lado a lado; o nome
 * completo vai no accessibilityLabel.
 */
export function ActionButtonPair({
  primary,
  secondary,
}: Readonly<{ primary: PairAction; secondary: PairAction }>) {
  // Um motivo só abaixo do par (não um embaixo de cada botão): os
  // dois desabilitados pelo mesmo motivo offline não duplicam o texto.
  const reason =
    (primary.disabled && primary.disabledReason) ||
    (secondary.disabled && secondary.disabledReason) ||
    undefined;
  return (
    <View>
      <View className="flex-row gap-3">
        <View style={{ flex: 1.3 }}>
          <Button
            label={primary.label}
            accessibilityLabel={primary.accessibilityLabel}
            onPress={primary.onPress}
            destructive={primary.destructive}
            disabled={primary.disabled}
            loading={primary.loading}
            disabledReason={primary.disabledReason}
            showDisabledReason={false}
          />
        </View>
        <View style={{ flex: 1 }}>
          <Button
            label={secondary.label}
            accessibilityLabel={secondary.accessibilityLabel}
            onPress={secondary.onPress}
            destructive={secondary.destructive}
            disabled={secondary.disabled}
            loading={secondary.loading}
            disabledReason={secondary.disabledReason}
            showDisabledReason={false}
            secondary
          />
        </View>
      </View>
      {reason ? (
        <View className="mt-2">
          <OfflineHint text={reason} />
        </View>
      ) : null}
    </View>
  );
}
