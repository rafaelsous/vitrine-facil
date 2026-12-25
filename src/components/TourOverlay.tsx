/**
 * Tour guiado por tela: overlay próprio (sem biblioteca pesada, no
 * padrão de toast/calendário/confirmação) + hook que decide quando
 * mostrar. Desenho aprovado em 2026-12-24 (desenho-tour.md).
 *
 * Regras: só conta nova (registro criado no cadastro) ou pedido em
 * Conta → Ajuda; conta existente na atualização é marcada como
 * vista em silêncio. Nunca sobre formulário, modal, teclado ou
 * carregamento — a tela informa `blocked` e o tour espera. Toque
 * fora não avança nem fecha; voltar do Android = Pular a tela.
 * Elemento fora da tela/lista vazia vira cartão sem anel, nunca
 * aponta para o lugar errado.
 */
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import {
  AccessibilityInfo,
  Dimensions,
  findNodeHandle,
  Keyboard,
  Modal,
  Platform,
  Pressable,
  StatusBar,
  Text,
  View,
  type ViewStyle,
} from "react-native";

import {
  TOUR_STEPS,
  TOUR_TAB_NAMES,
  allTourScreensSeen,
  loadTourReplayScreen,
  loadTourState,
  markTourScreen,
  nextTourScreen,
  saveTourState,
  setTourReplayScreen,
  skipAllTourScreens,
  startTourReplay,
  type TourScreen,
} from "../lib/tour";
import { useApp } from "../store/AppStore";
import { getThemeColors } from "../theme";
import { ActionButtonPair } from "./Button";

export type TourNavigation = {
  addListener: (event: "focus" | "blur", callback: () => void) => () => void;
  navigate?: (tabName: string) => void;
};

type TargetRect = { x: number; y: number; width: number; height: number };

/**
 * Converte a medição para a coordenada do overlay. No Android,
 * `measureInWindow` devolve `y` sem a altura da barra de status,
 * mas o Modal do tour é `statusBarTranslucent` e ocupa a tela
 * inteira, barra incluída: sem somar a barra, o anel nasce
 * deslocado para cima exatamente essa altura (visto em aparelho
 * em todas as telas). No iOS a medição já é na tela inteira.
 */
export function tourHighlightRect(
  rect: TargetRect,
  platformOS: string,
  statusBarHeight: number | null | undefined,
): TargetRect {
  if (platformOS !== "android") return rect;
  return { ...rect, y: rect.y + (statusBarHeight ?? 0) };
}

/**
 * Anel só com o alvo inteiro na tela. Alvo parcialmente fora
 * (Home rolada com o card de saldo cortado no topo, print de
 * 2026-12-24) vira cartão central, nunca anel cortado apontando
 * para um pedaço de elemento.
 */
export function isTourTargetFullyVisible(rect: TargetRect, windowHeight: number): boolean {
  return rect.width > 0 && rect.height > 0 && rect.y >= 0 && rect.y + rect.height <= windowHeight;
}
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

type TargetNode = {
  measureInWindow: (
    callback: (x: number, y: number, width: number, height: number) => void,
  ) => void;
};

export type ScreenTour = {
  /** Elemento do overlay para renderizar na raiz da tela. */
  element: ReactNode;
  /** Ref callback para registrar o alvo de um passo (índice). */
  targetRef: (step: number) => (node: TargetNode | null) => void;
  /**
   * Rever agora (Conta → Ajuda): limpa as marcas, vai para o Início
   * e segue a ordem das abas até a Conta.
   */
  restart: () => Promise<void>;
};

/** Envolve o elemento destacado de um passo do tour. */
export function TourTarget({
  tour,
  step,
  style,
  children,
}: Readonly<{
  tour: ScreenTour;
  step: number;
  style?: ViewStyle;
  children: ReactNode;
}>) {
  return (
    <View ref={tour.targetRef(step) as never} collapsable={false} style={style}>
      {children}
    </View>
  );
}

export function useScreenTour(
  screen: TourScreen,
  options: Readonly<{
    navigation?: TourNavigation;
    blocked?: boolean;
    /**
     * Preparação antes de abrir (ex.: Home rola ao topo). O tour
     * espera a rolagem/layout assentar antes de medir o alvo.
     */
    onBeforeShow?: () => void;
  }>,
): ScreenTour {
  const { currentUser, isDark } = useApp();
  const userId = currentUser?.id;
  const blocked = options.blocked ?? false;
  const [focused, setFocused] = useState(true);
  const [focusCount, setFocusCount] = useState(0);
  const [keyboardVisible, setKeyboardVisible] = useState(false);
  const [step, setStep] = useState<number | null>(null);
  const [measured, setMeasured] = useState<{ step: number; rect: TargetRect } | null>(null);
  const rect = measured && measured.step === step ? measured.rect : null;
  const targetsRef = useRef<Record<number, TargetNode | null>>({});
  // Fechou nesta sessão (Entendi/Pular/Pular tudo): a decisão de
  // mostrar não pode reabrir enquanto a marca ainda está gravando
  // no AsyncStorage — era a causa de o tour abrir uma segunda vez
  // logo depois de concluir ou pular. A revisão guiada é a única
  // exceção: ela volta à tela de propósito, com o marcador nela.
  const dismissedRef = useRef(false);
  const onBeforeShowRef = useRef(options.onBeforeShow);
  useEffect(() => {
    onBeforeShowRef.current = options.onBeforeShow;
  }, [options.onBeforeShow]);
  const steps = TOUR_STEPS[screen];

  useEffect(() => {
    dismissedRef.current = false;
  }, [userId]);

  useEffect(() => {
    const navigation = options.navigation;
    if (!navigation || typeof navigation.addListener !== "function") return undefined;
    const offFocus = navigation.addListener("focus", () => {
      setFocused(true);
      setFocusCount((count) => count + 1);
    });
    const offBlur = navigation.addListener("blur", () => setFocused(false));
    return () => {
      offFocus();
      offBlur();
    };
  }, [options.navigation]);

  useEffect(() => {
    const show = Keyboard.addListener("keyboardDidShow", () => setKeyboardVisible(true));
    const hide = Keyboard.addListener("keyboardDidHide", () => setKeyboardVisible(false));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);

  // Decide mostrar: focada, livre (sem formulário/modal/teclado/
  // carregamento) e tela ainda não vista/pulada por conta nova.
  useEffect(() => {
    if (!userId || !focused || blocked || keyboardVisible || step !== null) return undefined;
    let active = true;
    const decide = async () => {
      const [state, replayScreen] = await Promise.all([
        loadTourState(userId),
        loadTourReplayScreen(userId),
      ]);
      if (!active) return false;
      if (state === null) {
        // Sem registro = conta anterior ao tour (ou outro aparelho):
        // marca tudo como visto em silêncio, sem interromper.
        void saveTourState(userId, allTourScreensSeen());
        return false;
      }
      if (state[screen]) return false;
      // Já fechou nesta sessão e não é a revisão guiada voltando
      // a esta tela: não reabre.
      if (dismissedRef.current && replayScreen !== screen) return false;
      return true;
    };
    const run = async () => {
      if (!(await decide())) return;
      await wait(600);
      // Reverifica ao disparar: concluir/pular grava a marca de
      // forma assíncrona, e a primeira leitura pode ter sido
      // feita antes de a gravação terminar.
      if (!active || !(await decide())) return;
      // Preparação (Home rola ao topo) antes de abrir: medir
      // com a tela ainda rolada cortava o anel no topo.
      const prepare = onBeforeShowRef.current;
      if (prepare) {
        prepare();
        await wait(450);
        if (!active || !(await decide())) return;
      }
      if (active) setStep(0);
    };
    void run();
    return () => {
      active = false;
    };
  }, [userId, focused, blocked, keyboardVisible, step, screen, focusCount]);

  // Mede o alvo ao exibir e remede após rolagem/layout assentar
  // (Home rolando ao topo, logo carregando). Alvo parcialmente
  // fora da tela não ganha anel cortado: cartão central até a
  // remedição confirmar o elemento inteiro visível.
  useEffect(() => {
    if (step === null) return undefined;
    let active = true;
    const measure = () => {
      const node = targetsRef.current[step];
      if (!node) return;
      node.measureInWindow((x, y, width, height) => {
        if (!active) return;
        const windowHeight = Dimensions.get("window").height;
        const rect = tourHighlightRect(
          { x, y, width, height },
          Platform.OS,
          StatusBar.currentHeight,
        );
        setMeasured(isTourTargetFullyVisible(rect, windowHeight) ? { step, rect } : null);
      });
    };
    measure();
    const timers = [250, 550].map((delay) => setTimeout(measure, delay));
    return () => {
      active = false;
      timers.forEach(clearTimeout);
    };
  }, [step]);

  const close = useCallback(
    (mark: "vista" | "pulada" | "tudo") => {
      dismissedRef.current = true;
      setStep(null);
      setMeasured(null);
      if (!userId) return;
      if (mark === "tudo") {
        void skipAllTourScreens(userId);
        return;
      }
      void (async () => {
        await markTourScreen(userId, screen, mark);
        // Revisão guiada: concluir/pular uma tela abre a próxima na
        // ordem das abas. Conta nova explorando não navega sozinha.
        if ((await loadTourReplayScreen(userId)) !== screen) return;
        const nextScreen = nextTourScreen(screen);
        await setTourReplayScreen(userId, nextScreen);
        if (nextScreen) options.navigation?.navigate?.(TOUR_TAB_NAMES[nextScreen]);
      })();
    },
    [userId, screen, options.navigation],
  );

  const next = useCallback(() => {
    if (step === null) return;
    if (step >= steps.length - 1) close("vista");
    else setStep(step + 1);
  }, [step, steps.length, close]);

  const restart = useCallback(async () => {
    if (!userId) return;
    dismissedRef.current = false;
    await startTourReplay(userId);
    // Começa sempre pelo Início: abrir sobre a Conta, onde fica o
    // botão de rever, não faz sentido para quem quer rever tudo.
    if (screen === "inicio") {
      const prepare = onBeforeShowRef.current;
      if (prepare) {
        prepare();
        await wait(450);
      }
      setStep(0);
    } else options.navigation?.navigate?.(TOUR_TAB_NAMES.inicio);
  }, [userId, screen, options.navigation]);

  const targetRef = useCallback(
    (index: number) => (node: TargetNode | null) => {
      targetsRef.current[index] = node;
    },
    [],
  );

  const element =
    step === null ? null : (
      <TourOverlay
        isDark={isDark}
        step={steps[step]}
        index={step}
        total={steps.length}
        rect={rect}
        onNext={next}
        onSkip={() => close("pulada")}
        onSkipAll={() => close("tudo")}
      />
    );

  return { element, targetRef, restart };
}

function TourOverlay({
  isDark,
  step,
  index,
  total,
  rect,
  onNext,
  onSkip,
  onSkipAll,
}: Readonly<{
  isDark: boolean;
  step: { title: string; text: string };
  index: number;
  total: number;
  rect: TargetRect | null;
  onNext: () => void;
  onSkip: () => void;
  onSkipAll: () => void;
}>) {
  const colors = getThemeColors(isDark);
  const [cardNode, setCardNode] = useState<number | null>(null);
  const windowHeight = Dimensions.get("window").height;
  const targetLow = rect !== null && rect.y > windowHeight / 2;

  useEffect(() => {
    if (cardNode) AccessibilityInfo.setAccessibilityFocus(cardNode);
  }, [cardNode, index]);

  return (
    <Modal
      animationType="fade"
      onRequestClose={onSkip}
      statusBarTranslucent
      navigationBarTranslucent
      transparent
      visible
    >
      <View
        style={{
          backgroundColor: "rgba(2, 6, 23, 0.55)",
          flex: 1,
          justifyContent: targetLow ? "flex-start" : "flex-end",
          paddingHorizontal: 20,
          paddingTop: targetLow ? 56 : 20,
          paddingBottom: targetLow ? 20 : 96,
        }}
      >
        {rect ? (
          <View
            pointerEvents="none"
            style={{
              borderColor: colors.primaryText,
              borderRadius: 18,
              borderWidth: 3,
              height: rect.height + 12,
              left: rect.x - 6,
              position: "absolute",
              top: rect.y - 6,
              width: rect.width + 12,
            }}
          />
        ) : null}
        <View
          ref={(node) => setCardNode(node ? (findNodeHandle(node) ?? null) : null)}
          style={{
            backgroundColor: colors.surface,
            borderColor: colors.border,
            borderRadius: 20,
            borderWidth: 1,
            padding: 20,
          }}
        >
          <Text
            accessibilityLiveRegion="polite"
            style={{ color: colors.muted, fontSize: 13, fontWeight: "700" }}
          >
            Dica {index + 1} de {total}
          </Text>
          <Text
            accessibilityRole="header"
            style={{ color: colors.text, fontSize: 20, fontWeight: "700", marginTop: 6 }}
          >
            {step.title}
          </Text>
          <Text style={{ color: colors.muted, fontSize: 16, lineHeight: 23, marginTop: 6 }}>
            {step.text}
          </Text>
          <View style={{ marginTop: 18 }}>
            <ActionButtonPair
              primary={{
                label: index >= total - 1 ? "Entendi" : "Próximo",
                accessibilityLabel:
                  index >= total - 1
                    ? "Entendi, fechar as dicas desta tela"
                    : `Próximo passo, dica ${index + 2} de ${total}`,
                onPress: onNext,
              }}
              secondary={{
                label: "Pular",
                accessibilityLabel: "Pular dicas desta tela",
                onPress: onSkip,
              }}
            />
          </View>
          {index === 0 ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Pular todas as dicas de todas as telas"
              onPress={onSkipAll}
              style={{
                alignItems: "center",
                marginTop: 12,
                minHeight: 44,
                justifyContent: "center",
              }}
            >
              <Text style={{ color: colors.primaryText, fontSize: 15, fontWeight: "600" }}>
                Pular tudo
              </Text>
            </Pressable>
          ) : null}
        </View>
      </View>
    </Modal>
  );
}
