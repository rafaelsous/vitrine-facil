import { Animated, Dimensions, Keyboard, Platform, Text } from "react-native";
import { act, cleanup, render, screen } from "@testing-library/react-native";

import {
  AppKeyboardAvoidingView,
  ModalKeyboardContainer,
} from "../components/AppKeyboardAvoidingView";

/**
 * Compensação de teclado: iOS usa KeyboardAvoidingView padding,
 * Android nenhuma (janela resize — compensar de novo contava o
 * teclado duas vezes). Modal recebe altura explícita janela menos
 * teclado, animada nos eventos will/did.
 */
const windowHeight = Dimensions.get("window").height;
const originalPlatform = Platform.OS;

type KeyboardCallback = (event: { endCoordinates: { height: number }; duration?: number }) => void;

let listeners: Record<string, KeyboardCallback[]>;
let removes: jest.Mock[];

function mockKeyboardListeners() {
  listeners = {};
  removes = [];
  return jest.spyOn(Keyboard, "addListener").mockImplementation(((
    event: string,
    callback: KeyboardCallback,
  ) => {
    listeners[event] ??= [];
    listeners[event].push(callback);
    const remove = jest.fn();
    removes.push(remove);
    return { remove };
  }) as never);
}

async function fireKeyboard(event: string, height: number, duration?: number) {
  await act(async () => {
    listeners[event]?.forEach((callback) => callback({ endCoordinates: { height }, duration }));
  });
}

function containerHeight(view: { toJSON: () => unknown }): number {
  const json = view.toJSON() as unknown as { props: { style: { height: number } } };
  return json.props.style.height;
}

afterEach(async () => {
  await cleanup();
  jest.restoreAllMocks();
  Platform.OS = originalPlatform;
  delete (Keyboard as { metrics?: unknown }).metrics;
  Dimensions.set({
    window: { width: 750, height: windowHeight, scale: 2, fontScale: 2 },
  });
});

describe("AppKeyboardAvoidingView", () => {
  it("iOS: KeyboardAvoidingView com behavior padding e flex explícito", async () => {
    Platform.OS = "ios";
    const view = await render(
      <AppKeyboardAvoidingView>
        <Text>conteúdo iOS</Text>
      </AppKeyboardAvoidingView>,
    );
    // Host do KeyboardAvoidingView: flex explícito + paddingBottom da
    // compensação (behavior="padding" não aparece no host).
    const json = view.toJSON() as unknown as { props: { style: unknown } };
    expect(json.props.style).toEqual([[{ flex: 1 }, undefined], { paddingBottom: 0 }]);
    expect(screen.getByText("conteúdo iOS")).toBeTruthy();
  });

  it("Android: View simples sem compensação (janela já redimensiona)", async () => {
    Platform.OS = "android";
    const view = await render(
      <AppKeyboardAvoidingView style={{ backgroundColor: "red" }}>
        <Text>conteúdo Android</Text>
      </AppKeyboardAvoidingView>,
    );
    // Sem paddingBottom de compensação: só flex + estilo recebido.
    const json = view.toJSON() as unknown as { props: { style: unknown } };
    expect(json.props.style).toEqual([{ flex: 1 }, { backgroundColor: "red" }]);
    expect(screen.getByText("conteúdo Android")).toBeTruthy();
  });
});

describe("ModalKeyboardContainer", () => {
  it("sem teclado, altura cheia; abre/fecha acompanhando os eventos", async () => {
    mockKeyboardListeners();
    const view = await render(
      <ModalKeyboardContainer>
        <Text>formulário do modal</Text>
      </ModalKeyboardContainer>,
    );
    expect(containerHeight(view)).toBe(windowHeight);
    expect(Object.keys(listeners).sort()).toEqual([
      "keyboardDidHide",
      "keyboardDidShow",
      "keyboardWillHide",
      "keyboardWillShow",
    ]);

    await fireKeyboard("keyboardDidShow", 334, 0);
    expect(containerHeight(view)).toBe(windowHeight - 334);

    await fireKeyboard("keyboardDidHide", 0, 0);
    expect(containerHeight(view)).toBe(windowHeight);

    // will* (iOS) anima para a mesma altura-alvo.
    await fireKeyboard("keyboardWillShow", 200, 0);
    expect(containerHeight(view)).toBe(windowHeight - 200);
    await fireKeyboard("keyboardWillHide", 0, 0);
    expect(containerHeight(view)).toBe(windowHeight);
    expect(screen.getByText("formulário do modal")).toBeTruthy();
  });

  it("modal aberto já com teclado nasce com a altura reduzida (metrics)", async () => {
    mockKeyboardListeners();
    (Keyboard as { metrics?: unknown }).metrics = () => ({
      height: 334,
      width: 750,
      screenX: 0,
      screenY: windowHeight - 334,
    });
    const view = await render(
      <ModalKeyboardContainer>
        <Text>já com teclado</Text>
      </ModalKeyboardContainer>,
    );
    expect(containerHeight(view)).toBe(windowHeight - 334);
  });

  it("sem duração no evento, anima em 250ms; com duração, usa a do teclado", async () => {
    mockKeyboardListeners();
    const timing = jest.spyOn(Animated, "timing");
    await render(
      <ModalKeyboardContainer>
        <Text>duração</Text>
      </ModalKeyboardContainer>,
    );
    timing.mockClear();

    await fireKeyboard("keyboardDidShow", 300);
    expect(timing).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ toValue: windowHeight - 300, duration: 250 }),
    );

    timing.mockClear();
    await fireKeyboard("keyboardDidHide", 0, 180);
    expect(timing).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ toValue: windowHeight, duration: 180 }),
    );

    timing.mockClear();
    await fireKeyboard("keyboardWillHide", 0);
    expect(timing).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ toValue: windowHeight, duration: 250 }),
    );
  });

  it("janela redimensionada pelo host com teclado aberto não conta duas vezes", async () => {
    mockKeyboardListeners();
    const view = await render(
      <ModalKeyboardContainer>
        <Text>resize do host</Text>
      </ModalKeyboardContainer>,
    );
    await fireKeyboard("keyboardDidShow", 334, 0);
    expect(containerHeight(view)).toBe(windowHeight - 334);

    // Host redimensionou a janela do modal: ela já é cheia - teclado.
    await act(async () => {
      Dimensions.set({
        window: { width: 750, height: windowHeight - 334, scale: 2, fontScale: 2 },
      });
    });
    expect(containerHeight(view)).toBe(windowHeight - 334);

    // Teclado fecha e a janela volta ao tamanho cheio.
    await fireKeyboard("keyboardDidHide", 0, 0);
    await act(async () => {
      Dimensions.set({
        window: { width: 750, height: windowHeight, scale: 2, fontScale: 2 },
      });
    });
    expect(containerHeight(view)).toBe(windowHeight);
  });

  it("desmontar remove as quatro escutas de teclado", async () => {
    mockKeyboardListeners();
    const view = await render(
      <ModalKeyboardContainer>
        <Text>desmonta</Text>
      </ModalKeyboardContainer>,
    );
    await view.unmount();
    expect(removes).toHaveLength(4);
    removes.forEach((remove) => expect(remove).toHaveBeenCalledTimes(1));
  });
});
