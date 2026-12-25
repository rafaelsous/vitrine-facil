import { cleanup, fireEvent, render, screen } from "@testing-library/react-native";

import { DateField, formatDateBR } from "../components/DateField";

describe("DateField", () => {
  // Relógio fixo: sem isso o teste depende do dia real (e do fuso do CI,
  // que roda em UTC e vira o dia antes do Brasil) — o rótulo do dia ganha
  // o sufixo "hoje" e a busca exata quebra a cada virada de dia/mês.
  beforeEach(() => {
    // Só a data é falsa; os timers continuam reais. Com todos os
    // timers falsos, a animação de abertura/fechamento do Modal do
    // calendário (Animated via requestAnimationFrame/setTimeout)
    // nunca avança e a limpeza da suíte fica pendurada depois de os
    // testes passarem — no Windows a suíte ficava em RUNS com
    // 366/366 verdes (2026-12-25).
    jest.useFakeTimers({
      doNotFake: [
        "setTimeout",
        "clearTimeout",
        "setInterval",
        "clearInterval",
        "setImmediate",
        "clearImmediate",
        "requestAnimationFrame",
        "cancelAnimationFrame",
        "queueMicrotask",
      ],
    });
    jest.setSystemTime(new Date(2026, 11, 22, 12));
  });

  afterEach(async () => {
    // Limpeza explícita antes de restaurar o relógio, como no tour:
    // desmonta o Modal com os timers ainda sob nosso controle.
    await cleanup();
    jest.clearAllTimers();
    jest.useRealTimers();
  });

  it("formata dd/MM/yyyy", async () => {
    expect(formatDateBR(new Date(2026, 11, 5))).toBe("05/12/2026");
    expect(formatDateBR(new Date(2026, 0, 31))).toBe("31/01/2026");
  });

  it("mostra a data e abre o calendário próprio ao tocar", async () => {
    const onChange = jest.fn();
    await render(
      <DateField label="Data inicial" value={new Date(2026, 11, 1)} onChange={onChange} />,
    );
    const field = screen.getByText("01/12/2026", { includeHiddenElements: true });
    await fireEvent.press(field);
    expect(screen.getByTestId("app-calendar", { includeHiddenElements: true })).toBeTruthy();
    expect(screen.getByLabelText("dezembro de 2026", { includeHiddenElements: true })).toBeTruthy();
    await fireEvent.press(
      screen.getByLabelText(/terça-feira, 22 de dezembro de 2026/, {
        includeHiddenElements: true,
      }),
    );
    expect(onChange).toHaveBeenCalledWith(new Date(2026, 11, 22));
  });

  it("desabilita dias depois do máximo (data da venda sem futuro)", async () => {
    const onChange = jest.fn();
    await render(
      <DateField
        label="Data da venda"
        value={new Date(2026, 11, 22)}
        maximumDate={new Date(2026, 11, 22)}
        onChange={onChange}
      />,
    );
    await fireEvent.press(screen.getByText("22/12/2026", { includeHiddenElements: true }));
    const future = screen.getByLabelText("quarta-feira, 23 de dezembro de 2026, indisponível", {
      includeHiddenElements: true,
    });
    expect(future.props.accessibilityState.disabled).toBe(true);
    await fireEvent.press(future);
    expect(onChange).not.toHaveBeenCalled();
  });
});
