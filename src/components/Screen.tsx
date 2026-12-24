import { createContext, useContext, useEffect, useRef, type ReactNode } from "react";
import { RefreshControl, ScrollView, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { getThemeColors } from "../theme";
import { useApp } from "../store/AppStore";
import { notifyError } from "../lib/toast";
import { AppKeyboardAvoidingView } from "./AppKeyboardAvoidingView";

type ScrollHandle = {
  scrollTo: (options: { x?: number; y?: number; animated?: boolean }) => void;
};

/**
 * Quem consome a safe area superior: normalmente a própria Screen
 * (edge "top"). Quando a faixa global de sincronização está visível
 * acima da navegação, é ela quem aplica insets.top — sem este sinal,
 * a faixa ficava por trás da barra de status e a Screen ainda
 * somava o inset abaixo dela, duplicando o respiro (2026-12-24).
 */
const TopSafeAreaConsumedContext = createContext(false);

export function TopSafeAreaConsumedProvider({
  consumed,
  children,
}: Readonly<{ consumed: boolean; children: ReactNode }>) {
  return (
    <TopSafeAreaConsumedContext.Provider value={consumed}>
      {children}
    </TopSafeAreaConsumedContext.Provider>
  );
}

/**
 * Estrutura comum das telas.
 *
 * Importante para a rolagem não travar:
 * - Nada de TouchableWithoutFeedback/Pressable envolvendo a tela inteira:
 *   um toque que disputa o gesto com a ScrollView faz a rolagem parar
 *   no meio. O teclado fecha ao arrastar (keyboardDismissMode) ou pelo
 *   botão voltar do Android.
 * - Teclado: no Android nenhuma compensação manual (a janela já
 *   redimensiona com resize); no iOS, KAV padding. Ver
 *   AppKeyboardAvoidingView — padding manual no Android conta o
 *   teclado duas vezes e abre um vão vazio na tela.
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
  const { isDark, isOnline, isRefreshing, refreshCurrentStore } = useApp();
  const topSafeAreaConsumed = useContext(TopSafeAreaConsumedContext);
  const internalScrollRef = useRef<ScrollHandle>(null);
  useEffect(() => {
    if (scrollToTopSignal > 0) {
      internalScrollRef.current?.scrollTo({ y: 0, animated: true });
    }
  }, [scrollToTopSignal]);
  const colors = getThemeColors(isDark);
  const refresh = async () => {
    // Offline o pull-to-refresh fica desligado (enabled=false): sem
    // disparo, sem spinner e sem cartão/toast de erro — a faixa
    // global já comunica a falta de conexão (2026-12-24).
    if (!isOnline) return;
    try {
      await refreshCurrentStore();
    } catch (error) {
      notifyError(error instanceof Error ? error.message : "Não foi possível atualizar.");
    }
  };
  const content = scroll ? (
    <ScrollView
      showsVerticalScrollIndicator={false}
      ref={internalScrollRef as never}
      className="px-5"
      style={{ flex: 1, backgroundColor: colors.background }}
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
            enabled={isOnline}
            refreshing={isOnline && isRefreshing}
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
    <View className="px-5" style={{ flex: 1, backgroundColor: colors.background }}>
      {children}
    </View>
  );
  return (
    // flex em style explícito: SafeAreaView é de biblioteca externa e
    // não recebe className do NativeWind sem cssInterop — com
    // className="flex-1" o flex era ignorado, a raiz tinha altura de
    // conteúdo e a FlatList das telas de lista colapsava a zero ao
    // redimensionar com o teclado (barra de ação logo abaixo do
    // cabeçalho, vão vazio enorme abaixo dela). Só edge "top": o
    // inferior é da tab bar/barra de ação, e inset inferior com
    // teclado aberto disputa altura com o conteúdo. Com a faixa de
    // sincronização visível, ela já consumiu o inset superior e a
    // edge sai para não duplicar (ver TopSafeAreaConsumedProvider).
    <SafeAreaView
      style={{ flex: 1, backgroundColor: colors.background }}
      edges={topSafeAreaConsumed ? [] : ["top"]}
    >
      <AppKeyboardAvoidingView className="flex-1">{content}</AppKeyboardAvoidingView>
    </SafeAreaView>
  );
}
