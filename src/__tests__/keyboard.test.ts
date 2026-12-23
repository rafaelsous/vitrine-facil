import { Keyboard } from "react-native";

import { bottomInsetPadding, dismissKeyboard, modalContainerHeight } from "../lib/keyboard";

describe("dismissKeyboard", () => {
  it("fecha o teclado (foco não volta para a busca ao fechar modal)", () => {
    const dismiss = jest.spyOn(Keyboard, "dismiss").mockImplementation(() => undefined);
    dismissKeyboard();
    expect(dismiss).toHaveBeenCalledTimes(1);
    dismiss.mockRestore();
  });
});

describe("modalContainerHeight", () => {
  it("sem teclado, altura cheia da janela", () => {
    expect(modalContainerHeight(800, 800, 0)).toBe(800);
  });

  it("host não redimensionou (Expo Go): janela menos teclado", () => {
    expect(modalContainerHeight(800, 800, 300)).toBe(500);
  });

  it("host já redimensionou: não conta o teclado duas vezes", () => {
    // Janela atual já é 800 - 300; resultado continua 500.
    expect(modalContainerHeight(500, 800, 300)).toBe(500);
  });

  it("teclado maior que a janela não gera altura negativa", () => {
    expect(modalContainerHeight(800, 800, 900)).toBe(0);
  });
});

describe("bottomInsetPadding", () => {
  it("respeita o mínimo sem inset", () => {
    expect(bottomInsetPadding(0, 16)).toBe(16);
  });

  it("usa o inset real da barra de gestos", () => {
    expect(bottomInsetPadding(24, 16)).toBe(24);
  });

  it("limita o inset quando ele vira a altura do teclado", () => {
    // Medido no aparelho: insets.bottom = 312 com teclado aberto fazia
    // o rodapé crescer de 130 para 442 e esmagar a lista a zero.
    expect(bottomInsetPadding(312, 16)).toBe(34);
  });
});
