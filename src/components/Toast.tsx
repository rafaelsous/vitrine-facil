import { useEffect, useState } from "react";
import { Animated, Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { CheckCircle2, CircleAlert, Info, TriangleAlert, X } from "lucide-react-native";

import { dismissToast, subscribeToasts, type ToastItem, type ToastType } from "../lib/toast";
import { getThemeColors } from "../theme";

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
    // Sem timer aqui: a expiração é central (lib/toast), uma vez só,
    // mesmo com vários viewports montados em janelas empilhadas.
    return () => animation.stop();
  }, [progress]);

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
 * Registro dos viewports montados, em ordem de montagem: só o da
 * janela do topo (último montado — modal sobre a raiz, modal sobre
 * modal) exibe a pilha central. Os de trás ficam quietos; quando o
 * do topo desmonta, o seguinte assume o que ainda estiver ativo,
 * sem duplicar nem ressuscitar toast já fechado/expirado.
 */
let nextViewportSeq = 1;
const mountedViewports = new Set<number>();
const viewportListeners = new Set<() => void>();

function notifyViewportChange() {
  viewportListeners.forEach((listener) => listener());
}

/**
 * Pilha de toasts no topo da tela. Renderizar na raiz do app E dentro
 * de cada Modal de tela cheia: o Modal é uma janela nativa separada e
 * cobre o viewport da raiz, escondendo o aviso enquanto está aberto.
 * A pilha é central (lib/toast) e só o viewport do topo exibe, então
 * cada aviso aparece uma única vez.
 */
export function ToastViewport({ isDark }: Readonly<{ isDark: boolean }>) {
  const insets = useSafeAreaInsets();
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [seq] = useState(() => nextViewportSeq++);
  const [, setRegistryTick] = useState(0);

  useEffect(() => subscribeToasts(setToasts), []);
  useEffect(() => {
    mountedViewports.add(seq);
    const listener = () => setRegistryTick((tick) => tick + 1);
    viewportListeners.add(listener);
    notifyViewportChange();
    return () => {
      mountedViewports.delete(seq);
      viewportListeners.delete(listener);
      notifyViewportChange();
    };
  }, [seq]);

  const isTopmost = seq === Math.max(...mountedViewports);
  if (!isTopmost || toasts.length === 0) return null;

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
        <ToastCard key={toast.id} toast={toast} isDark={isDark} onDismiss={dismissToast} />
      ))}
    </View>
  );
}
