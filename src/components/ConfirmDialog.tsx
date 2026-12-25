import { useEffect, useState } from "react";
import { Modal, Pressable, Text, View } from "react-native";
import { TriangleAlert } from "lucide-react-native";
import { ConfirmRequest, subscribeConfirmRequests } from "../lib/confirm";
import { getThemeColors } from "../theme";
import { ActionButtonPair } from "./Button";
import { dismissKeyboard } from "../lib/keyboard";

/**
 * Popup de confirmação no visual do app (tema claro/escuro), no lugar
 * do Alert nativo. Montado uma vez na raiz (App.tsx); as telas pedem a
 * confirmação com confirmAction() de src/lib/confirm.ts.
 *
 * Tocar fora ou o botão voltar do Android cancelam. Confirmar e
 * cancelar ficam lado a lado, como todo par de ação do app.
 */
export function ConfirmDialogViewport({ isDark }: Readonly<{ isDark: boolean }>) {
  const colors = getThemeColors(isDark);
  const [queue, setQueue] = useState<ConfirmRequest[]>([]);
  const current = queue[0];

  useEffect(
    () =>
      subscribeConfirmRequests((request) => {
        setQueue((previous) => [...previous, request]);
      }),
    [],
  );

  if (!current) return null;

  const finish = (confirmed: boolean) => {
    // Sem dismiss, cancelar a exclusão devolvia o foco para a busca
    // da lista atrás do diálogo e o teclado reabria sozinho.
    dismissKeyboard();
    setQueue((previous) => previous.slice(1));
    current.resolve(confirmed);
  };
  const accent = current.destructive ? colors.danger : colors.primaryText;

  return (
    <Modal
      animationType="fade"
      onRequestClose={() => finish(false)}
      statusBarTranslucent
      navigationBarTranslucent
      transparent
      visible
    >
      <Pressable
        accessibilityLabel="Fechar confirmação"
        onPress={() => finish(false)}
        style={{
          alignItems: "center",
          backgroundColor: "rgba(2, 6, 23, 0.55)",
          flex: 1,
          justifyContent: "center",
          padding: 24,
        }}
      >
        {/* Pressable interno sem onPress: tocar no cartão não fecha. */}
        <Pressable
          accessibilityRole="alert"
          style={{
            backgroundColor: colors.surface,
            borderColor: colors.border,
            borderRadius: 20,
            borderWidth: 1,
            maxWidth: 440,
            padding: 24,
            width: "100%",
          }}
        >
          <View style={{ alignItems: "center", gap: 12 }}>
            <View
              style={{
                alignItems: "center",
                backgroundColor: colors.selectedSurface,
                borderRadius: 999,
                height: 56,
                justifyContent: "center",
                width: 56,
              }}
            >
              <TriangleAlert color={accent} size={28} />
            </View>
            <Text
              style={{
                color: colors.text,
                fontSize: 20,
                fontWeight: "700",
                textAlign: "center",
              }}
            >
              {current.title}
            </Text>
            <Text
              style={{
                color: colors.muted,
                fontSize: 16,
                lineHeight: 23,
                textAlign: "center",
              }}
            >
              {current.message}
            </Text>
          </View>
          <View style={{ marginTop: 24 }}>
            <ActionButtonPair
              primary={{
                label: current.confirmLabel,
                accessibilityLabel: current.confirmLabel,
                destructive: current.destructive,
                onPress: () => finish(true),
              }}
              secondary={{
                label: current.cancelLabel,
                accessibilityLabel: current.cancelLabel,
                onPress: () => finish(false),
              }}
            />
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}
