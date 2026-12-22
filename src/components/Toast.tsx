import { useEffect, useState } from "react";
import { Animated, Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { CheckCircle2, CircleAlert, Info, TriangleAlert, X } from "lucide-react-native";

import { subscribeToasts, type ToastItem, type ToastType } from "../lib/toast";
import { getThemeColors } from "../theme";

const MAX_VISIBLE = 3;

/** Aparência de cada tipo: ícone Lucide, cor de destaque e rótulo. */
function toastAppearance(type: ToastType, isDark: boolean) {
  const colors = getThemeColors(isDark);
  switch (type) {
    case "success":
      return { Icon: CheckCircle2, accent: colors.success, label: "Sucesso" };
    case "error":
      return { Icon: CircleAlert, accent: colors.danger, label: "Erro" };
    case "warning":
      return { Icon: TriangleAlert, accent: colors.warning, label: "Atenção" };
    case "info":
      return { Icon: Info, accent: colors.primaryText, label: "Informação" };
  }
}

function ToastCard({
  toast,
  isDark,
  onDismiss,
}: Readonly<{ toast: ToastItem; isDark: boolean; onDismiss: (id: number) => void }>) {
  const colors = getThemeColors(isDark);
  const { Icon, accent, label } = toastAppearance(toast.type, isDark);
  const [progress] = useState(() => new Animated.Value(0));

  useEffect(() => {
    const animation = Animated.timing(progress, {
      toValue: 1,
      duration: 220,
      useNativeDriver: true,
    });
    animation.start();
    const timer = setTimeout(() => onDismiss(toast.id), toast.duration);
    return () => {
      animation.stop();
      clearTimeout(timer);
    };
  }, [onDismiss, progress, toast.duration, toast.id]);

  return (
    <Animated.View
      accessibilityRole="alert"
      accessibilityLabel={`${label}: ${toast.message}`}
      style={{
        opacity: progress,
        transform: [
          {
            translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [-16, 0] }),
          },
        ],
        backgroundColor: colors.surface,
        borderColor: colors.border,
        borderLeftColor: accent,
        borderLeftWidth: 6,
        borderWidth: 1,
        borderRadius: 16,
        paddingVertical: 12,
        paddingLeft: 14,
        paddingRight: 8,
        flexDirection: "row",
        alignItems: "center",
        gap: 10,
        shadowColor: "#000",
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.18,
        shadowRadius: 8,
        elevation: 6,
      }}
    >
      <Icon color={accent} size={26} />
      <View style={{ flex: 1 }}>
        <Text style={{ color: accent, fontSize: 13, fontWeight: "700" }}>{label}</Text>
        <Text style={{ color: colors.text, fontSize: 15, lineHeight: 20 }}>{toast.message}</Text>
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Fechar notificação"
        onPress={() => onDismiss(toast.id)}
        style={{
          minWidth: 44,
          minHeight: 44,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <X color={colors.muted} size={20} />
      </Pressable>
    </Animated.View>
  );
}

/**
 * Pilha de toasts no topo da tela. Renderizar na raiz do app E dentro
 * de cada Modal de tela cheia: o Modal é uma janela nativa separada e
 * cobre o viewport da raiz, escondendo o aviso enquanto está aberto.
 */
export function ToastViewport({ isDark }: Readonly<{ isDark: boolean }>) {
  const insets = useSafeAreaInsets();
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  useEffect(
    () =>
      subscribeToasts((toast) =>
        setToasts((current) => [...current.slice(-(MAX_VISIBLE - 1)), toast]),
      ),
    [],
  );

  const dismiss = (id: number) =>
    setToasts((current) => current.filter((toast) => toast.id !== id));

  if (toasts.length === 0) return null;

  return (
    <View
      pointerEvents="box-none"
      style={{
        position: "absolute",
        top: insets.top + 12,
        left: 16,
        right: 16,
        gap: 10,
        zIndex: 20000,
        elevation: 20000,
      }}
    >
      {toasts.map((toast) => (
        <ToastCard key={toast.id} toast={toast} isDark={isDark} onDismiss={dismiss} />
      ))}
    </View>
  );
}
