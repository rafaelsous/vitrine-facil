import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  Animated,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  View,
  useWindowDimensions,
  type KeyboardEvent,
  type ViewStyle,
} from "react-native";

import { modalContainerHeight } from "../lib/keyboard";

/**
 * Compensação de teclado do app.
 *
 * iOS: KeyboardAvoidingView com behavior="padding" (keyboardWillShow
 * anima junto com o teclado; no iOS a janela não redimensiona).
 *
 * Android: NENHUMA compensação manual. O app usa
 * softwareKeyboardLayoutMode="resize" (app.json): a janela já
 * redimensiona com o teclado — nos prints de 2026-12-23 a tab bar
 * aparece acima do teclado, provando o redimensionamento. Qualquer
 * padding manual por cima (KAV behavior="padding" ou compensação
 * medida) conta o teclado duas vezes: esmaga o conteúdo flexível a
 * zero e abre um vão vazio enorme entre a barra de ação e a tab bar,
 * em todas as telas. Não reintroduzir compensação no Android.
 *
 * O flex: 1 vai em style explícito, nunca só em className: este é um
 * componente customizado e a cadeia de altura das telas de lista
 * (cabeçalho + FlatList flex: 1 + barra inferior) não pode depender
 * de className atravessando componente próprio/biblioteca — quando um
 * elo perde o flex, a FlatList colapsa a zero no resize do teclado e
 * a barra de ação sobe para logo abaixo do cabeçalho, com um vão
 * vazio enorme abaixo dela (print de 2026-12-23, já sem compensação).
 */
export function AppKeyboardAvoidingView({
  children,
  className,
  style,
}: Readonly<{
  children: ReactNode;
  className?: string;
  style?: ViewStyle;
}>) {
  if (Platform.OS === "ios") {
    return (
      <KeyboardAvoidingView className={className} behavior="padding" style={[{ flex: 1 }, style]}>
        {children}
      </KeyboardAvoidingView>
    );
  }

  return (
    <View className={className} style={[{ flex: 1 }, style]}>
      {children}
    </View>
  );
}

/**
 * Contêiner dos modais com campo de texto (venda, seletor de cliente,
 * detalhes, compartilhar, folha de tamanhos): altura EXPLÍCITA =
 * janela menos teclado, animada junto com ele.
 *
 * Não depende de flex nem de a janela do Modal redimensionar: no
 * Expo Go ela não redimensiona como a janela principal, e a lista
 * colapsava com vão vazio até o teclado mesmo com ScrollView comum e
 * flex explícito (prints de 2026-12-23, registrar/editar venda).
 * Dentro dele, a área rolável usa `flex: 1` e o rodapé fica no fluxo
 * logo acima do teclado. Sem teclado, altura cheia. Ver
 * `modalContainerHeight` em src/lib/keyboard.ts.
 */
export function ModalKeyboardContainer({
  children,
  style,
}: Readonly<{
  children: ReactNode;
  style?: ViewStyle;
}>) {
  const { height: windowHeight } = useWindowDimensions();
  // Altura da janela sem teclado; atualizada sempre que a janela muda
  // com o teclado fechado (rotação, abertura do modal).
  const initialKeyboardHeight = Keyboard.metrics?.()?.height ?? 0;
  const fullHeightRef = useRef(windowHeight);
  const keyboardHeightRef = useRef(initialKeyboardHeight);
  const [height] = useState(
    () =>
      new Animated.Value(modalContainerHeight(windowHeight, windowHeight, initialKeyboardHeight)),
  );
  const windowHeightRef = useRef(windowHeight);

  useEffect(() => {
    const animateTo = (duration: number) => {
      const target = modalContainerHeight(
        windowHeightRef.current,
        fullHeightRef.current,
        keyboardHeightRef.current,
      );
      Animated.timing(height, {
        toValue: target,
        duration,
        useNativeDriver: false,
      }).start();
    };
    const onShow = (event: KeyboardEvent) => {
      keyboardHeightRef.current = event.endCoordinates.height;
      animateTo(event.duration ?? 250);
    };
    const onHide = (event: KeyboardEvent) => {
      keyboardHeightRef.current = 0;
      animateTo(event.duration ?? 250);
    };
    // will* anima junto no iOS; did* é o que o Android emite. Os dois
    // juntos são idempotentes: animam para a mesma altura-alvo.
    const subscriptions = [
      Keyboard.addListener("keyboardWillShow", onShow),
      Keyboard.addListener("keyboardDidShow", onShow),
      Keyboard.addListener("keyboardWillHide", onHide),
      Keyboard.addListener("keyboardDidHide", onHide),
    ];
    return () => subscriptions.forEach((subscription) => subscription.remove());
  }, [height]);

  useEffect(() => {
    windowHeightRef.current = windowHeight;
    if (keyboardHeightRef.current === 0) {
      fullHeightRef.current = windowHeight;
    }
    const target = modalContainerHeight(
      windowHeight,
      fullHeightRef.current,
      keyboardHeightRef.current,
    );
    Animated.timing(height, {
      toValue: target,
      duration: 0,
      useNativeDriver: false,
    }).start();
  }, [height, windowHeight]);

  return <Animated.View style={[{ height }, style]}>{children}</Animated.View>;
}
