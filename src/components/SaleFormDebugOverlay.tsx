import { Keyboard, Platform, Text, View, useWindowDimensions } from "react-native";
import Constants from "expo-constants";

/**
 * ⚠️ TEMPORÁRIO — overlay de medição do modal de venda (2026-12-23).
 *
 * O modal registrar/editar venda continua quebrando no Expo Go do
 * Rafael mesmo com altura explícita (ModalKeyboardContainer), e as
 * correções por leitura de código não fecharam. Este overlay só MEDE:
 * mostra janela, teclado, altura calculada e o onLayout real de
 * contêiner, ScrollView e rodapé, para o print dizer onde a altura
 * se perde. Não bloqueia toques (pointerEvents="none").
 *
 * REMOVER depois do diagnóstico: apagar este arquivo e os pontos
 * marcados "DEBUG temporário" em SaleFormModal.tsx,
 * AppKeyboardAvoidingView.tsx (props onLayout/onHeightInfo do
 * ModalKeyboardContainer) e o onLayout do SaleFormFooterBar.
 */

export type DebugLayout = { y: number; height: number } | null;

function fmt(value: number | null | undefined): string {
  return value === null || value === undefined ? "—" : String(Math.round(value));
}

function fmtLayout(layout: DebugLayout): string {
  return layout ? `y=${fmt(layout.y)} h=${fmt(layout.height)}` : "—";
}

export function SaleFormDebugOverlay({
  calculatedHeight,
  keyboardHeight,
  containerLayout,
  scrollLayout,
  footerLayout,
}: Readonly<{
  /** Altura-alvo calculada pelo ModalKeyboardContainer. */
  calculatedHeight: number | null;
  /** Altura do teclado pelos eventos Keyboard (a que o contêiner usa). */
  keyboardHeight: number | null;
  containerLayout: DebugLayout;
  scrollLayout: DebugLayout;
  footerLayout: DebugLayout;
}>) {
  const { width, height } = useWindowDimensions();
  const metricsHeight = Keyboard.metrics?.()?.height ?? null;
  const environment = Constants.executionEnvironment;
  return (
    <View
      pointerEvents="none"
      style={{
        position: "absolute",
        top: 4,
        alignSelf: "center",
        zIndex: 999,
        elevation: 999,
        borderRadius: 8,
        paddingHorizontal: 10,
        paddingVertical: 6,
        backgroundColor: "rgba(0,0,0,0.82)",
      }}
    >
      <Text style={{ color: "#FDE68A", fontSize: 11, fontWeight: "700" }}>
        DEBUG venda — temporário
      </Text>
      <Text style={{ color: "#FFFFFF", fontSize: 11 }}>
        {`plat=${Platform.OS} env=${environment}${environment === "storeClient" ? " (Expo Go)" : ""}`}
      </Text>
      <Text style={{ color: "#FFFFFF", fontSize: 11 }}>
        {`janela ${fmt(width)}x${fmt(height)} · teclado evento=${fmt(keyboardHeight)} metrics=${fmt(metricsHeight)}`}
      </Text>
      <Text style={{ color: "#FFFFFF", fontSize: 11 }}>
        {`calc contêiner=${fmt(calculatedHeight)} · real ${fmtLayout(containerLayout)}`}
      </Text>
      <Text style={{ color: "#FFFFFF", fontSize: 11 }}>
        {`scroll ${fmtLayout(scrollLayout)} · rodapé ${fmtLayout(footerLayout)}`}
      </Text>
    </View>
  );
}
