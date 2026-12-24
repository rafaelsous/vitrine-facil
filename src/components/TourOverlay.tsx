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
  Pressable,
  Text,
  View,
  type ViewStyle,
} from "react-native";

import {
  TOUR_STEPS,
  allTourScreensSeen,
  loadTourState,
  markTourScreen,
  resetTour,
  saveTourState,
  skipAllTourScreens,
  type TourScreen,
} from "../lib/tour";
import { useApp } from "../store/AppStore";
import { getThemeColors } from "../theme";
import { ActionButtonPair } from "./Button";

export type TourNavigation = {
  addListener: (event: "focus" | "blur", callback: () => void) => () => void;
};

type TargetRect = { x: number; y: number; width: number; height: number };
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
  /** Rever agora (Conta → Ajuda): limpa as marcas e começa. */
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
  options: Readonly<{ navigation?: TourNavigation; blocked?: boolean }>,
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
  const steps = TOUR_STEPS[screen];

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
    let timer: ReturnType<typeof setTimeout> | undefined;
    void loadTourState(userId).then((state) => {
      if (!active) return;
      if (state === null) {
        // Sem registro = conta anterior ao tour (ou outro aparelho):
        // marca tudo como visto em silêncio, sem interromper.
        void saveTourState(userId, allTourScreensSeen());
        return;
      }
      if (state[screen]) return;
      timer = setTimeout(() => {
        if (active) setStep(0);
      }, 600);
    });
    return () => {
      active = false;
      if (timer) clearTimeout(timer);
    };
  }, [userId, focused, blocked, keyboardVisible, step, screen, focusCount]);

  // Mede o alvo do passo ao exibir; fora da tela vira cartão central.
  useEffect(() => {
    if (step === null) return;
    const node = targetsRef.current[step];
    if (!node) return;
    node.measureInWindow((x, y, width, height) => {
      const windowHeight = Dimensions.get("window").height;
      if (width > 0 && height > 0 && y + height > 0 && y < windowHeight) {
        setMeasured({ step, rect: { x, y, width, height } });
      }
    });
  }, [step]);

  const close = useCallback(
    (mark: "vista" | "pulada" | "tudo") => {
      setStep(null);
      setMeasured(null);
      if (!userId) return;
      if (mark === "tudo") void skipAllTourScreens(userId);
      else void markTourScreen(userId, screen, mark);
    },
    [userId, screen],
  );

  const next = useCallback(() => {
    if (step === null) return;
    if (step >= steps.length - 1) close("vista");
    else setStep(step + 1);
  }, [step, steps.length, close]);

  const restart = useCallback(async () => {
    if (!userId) return;
    await resetTour(userId);
    setStep(0);
  }, [userId]);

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
    <Modal animationType="fade" onRequestClose={onSkip} statusBarTranslucent transparent visible>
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
