import { useEffect, useRef } from "react";
import { KeyboardAvoidingView, Platform, RefreshControl, ScrollView, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { getThemeColors } from "../theme";
import { useApp } from "../store/AppStore";
import { notifyError } from "../lib/toast";

type ScrollHandle = {
  scrollTo: (options: { x?: number; y?: number; animated?: boolean }) => void;
};

/**
 * Estrutura comum das telas.
 *
 * Importante para a rolagem não travar:
 * - Nada de TouchableWithoutFeedback/Pressable envolvendo a tela inteira:
 *   um toque que disputa o gesto com a ScrollView faz a rolagem parar
 *   no meio. O teclado fecha ao arrastar (keyboardDismissMode) ou pelo
 *   botão voltar do Android.
 * - No Android quem ajusta a tela ao teclado é o próprio sistema
 *   (adjustResize); KeyboardAvoidingView com behavior="height" brigava
 *   com esse ajuste e mudava a altura da lista durante o gesto.
 */
export function Screen({
  children,
  scroll = false,
  refreshable = true,
  scrollToTopSignal = 0,
  onNearEnd,
}: Readonly<{
  children: React.ReactNode;
  scroll?: boolean;
  /** Pull-to-refresh só nas telas de dados (não no login). */
  refreshable?: boolean;
  /** Incrementar este valor rola a tela para o topo (ex.: abrir formulário). */
  scrollToTopSignal?: number;
  /** Chamado ao rolar perto do fim (paginação incremental das listas). */
  onNearEnd?: () => void;
}>) {
  const { isDark, isRefreshing, refreshCurrentStore } = useApp();
  const internalScrollRef = useRef<ScrollHandle>(null);
  useEffect(() => {
    if (scrollToTopSignal > 0) {
      internalScrollRef.current?.scrollTo({ y: 0, animated: true });
    }
  }, [scrollToTopSignal]);
  const colors = getThemeColors(isDark);
  const refresh = async () => {
    try {
      await refreshCurrentStore();
    } catch (error) {
      notifyError(error instanceof Error ? error.message : "Não foi possível atualizar.");
    }
  };
  const content = scroll ? (
    <ScrollView
      ref={internalScrollRef as never}
      className="flex-1 px-5"
      style={{ backgroundColor: colors.background }}
      // Folga inferior generosa: o último formulário/botão nunca fica
      // escondido atrás da tab bar nem colado no fim da rolagem.
      contentContainerStyle={{ paddingTop: 4, paddingBottom: 72 }}
      scrollEventThrottle={200}
      onScroll={
        onNearEnd
          ? (event) => {
              const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
              if (contentOffset.y + layoutMeasurement.height >= contentSize.height - 480) {
                onNearEnd();
              }
            }
          : undefined
      }
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      // iOS: rola o campo focado para a área visível acima do teclado.
      automaticallyAdjustKeyboardInsets
      nestedScrollEnabled
      refreshControl={
        refreshable ? (
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={refresh}
            tintColor={colors.primaryText}
            colors={[colors.primary]}
          />
        ) : undefined
      }
    >
      {children}
    </ScrollView>
  ) : (
    <View className="flex-1 px-5" style={{ backgroundColor: colors.background }}>
      {children}
    </View>
  );
  return (
    <SafeAreaView
      className="flex-1"
      style={{ backgroundColor: colors.background }}
      edges={["top", "bottom"]}
    >
      <KeyboardAvoidingView
        className="flex-1"
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        keyboardVerticalOffset={Platform.OS === "ios" ? 12 : 0}
      >
        {content}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
