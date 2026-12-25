import { act, fireEvent, render, screen } from "@testing-library/react-native";

import { ToastViewport } from "../components/Toast";
import { notifyError, notifySuccess, notifyWarning } from "../lib/toast";

describe("ToastViewport", () => {
  // Relógio falso: toast expira por timer real (3,5–5,5s) e, em
  // máquina lenta/CI com cobertura, expirava antes da asserção —
  // falha intermitente sem relação com o comportamento (2026-12-25).
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.clearAllTimers();
    jest.useRealTimers();
  });

  it("exibe sucesso, atenção e erro com rótulo do tipo", async () => {
    await render(<ToastViewport isDark={false} />);
    await act(async () => notifySuccess("Produto cadastrado."));
    await act(async () => notifyWarning("Confira a quantidade."));
    await act(async () => notifyError("Não foi possível salvar."));
    expect(screen.getByLabelText("Sucesso: Produto cadastrado.")).toBeTruthy();
    expect(screen.getByLabelText("Atenção: Confira a quantidade.")).toBeTruthy();
    expect(screen.getByLabelText("Erro: Não foi possível salvar.")).toBeTruthy();
  });

  it("com viewports empilhados, exibe uma vez só e fechar não ressuscita", async () => {
    // Raiz + modal: antes cada viewport tinha a própria cópia e o
    // aviso fechado numa janela reaparecia na de trás.
    const view = await render(
      <>
        <ToastViewport isDark={false} />
        <ToastViewport isDark={false} />
      </>,
    );
    await act(async () => notifyWarning("Aviso único do compartilhamento."));
    expect(screen.getAllByLabelText("Atenção: Aviso único do compartilhamento.")).toHaveLength(1);
    const closeButtons = screen.getAllByLabelText("Fechar notificação");
    await fireEvent.press(closeButtons[closeButtons.length - 1]);
    expect(screen.queryByLabelText("Atenção: Aviso único do compartilhamento.")).toBeNull();
    // Janela do topo desmonta (modal fecha): nada reaparece atrás.
    await view.rerender(<ToastViewport isDark={false} />);
    expect(screen.queryByLabelText("Atenção: Aviso único do compartilhamento.")).toBeNull();
  });
});
