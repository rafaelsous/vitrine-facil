import { act, cleanup, fireEvent, render, screen } from "@testing-library/react-native";

import { Button } from "../components/Button";
import { Chip } from "../components/Chip";
import { DateField, formatDateBR } from "../components/DateField";
import { ToastViewport } from "../components/Toast";
import { SaleDetailModal } from "../components/DetailModals";
import type { Sale } from "../store/AppStore";
import { notifyError, notifySuccess, notifyWarning } from "../lib/toast";
import { Keyboard } from "react-native";
import { themeColors } from "../theme";

afterEach(async () => {
  await cleanup();
});

describe("Chip", () => {
  it("mostra estado selecionado e responde ao toque", async () => {
    const onPress = jest.fn();
    await render(<Chip label="Roupas" selected onPress={onPress} />);
    const chip = screen.getByLabelText("Roupas");
    expect(chip.props.accessibilityState.selected).toBe(true);
    fireEvent.press(chip);
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it("pressionar e soltar não quebra o chip", async () => {
    await render(<Chip label="Bolsas" selected={false} onPress={jest.fn()} />);
    const chip = screen.getByLabelText("Bolsas");
    await fireEvent(chip, "pressIn");
    await fireEvent(chip, "pressOut");
    expect(chip).toBeTruthy();
  });

  it("não selecionado anuncia selected=false", async () => {
    await render(<Chip label="Calçados" selected={false} onPress={jest.fn()} />);
    expect(screen.getByLabelText("Calçados").props.accessibilityState.selected).toBe(false);
  });
});

describe("Button", () => {
  it("desabilitado não chama onPress e anuncia o estado", async () => {
    const onPress = jest.fn();
    await render(<Button label="Salvar produto" onPress={onPress} disabled />);
    const button = screen.getByLabelText("Salvar produto");
    expect(button.props.accessibilityState.disabled).toBe(true);
    fireEvent.press(button);
    expect(onPress).not.toHaveBeenCalled();
  });

  it("destrutivo chama onPress", async () => {
    const onPress = jest.fn();
    await render(<Button label="Sair" onPress={onPress} destructive />);
    fireEvent.press(screen.getByLabelText("Sair"));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it("secundário chama onPress", async () => {
    const onPress = jest.fn();
    await render(<Button label="Cancelar" onPress={onPress} secondary />);
    fireEvent.press(screen.getByLabelText("Cancelar"));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it("loading anuncia ocupado e não chama onPress", async () => {
    const onPress = jest.fn();
    await render(<Button label="Salvando" onPress={onPress} loading />);
    const button = screen.getByLabelText("Salvando");
    expect(button.props.accessibilityState.busy).toBe(true);
    fireEvent.press(button);
    expect(onPress).not.toHaveBeenCalled();
  });

  it("habilitado chama onPress", async () => {
    const onPress = jest.fn();
    await render(<Button label="Salvar" onPress={onPress} />);
    fireEvent.press(screen.getByLabelText("Salvar"));
    expect(onPress).toHaveBeenCalledTimes(1);
  });
});

describe("ToastViewport", () => {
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

describe("DateField", () => {
  // Relógio fixo: sem isso o teste depende do dia real (e do fuso do CI,
  // que roda em UTC e vira o dia antes do Brasil) — o rótulo do dia ganha
  // o sufixo "hoje" e a busca exata quebra a cada virada de dia/mês.
  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date(2026, 11, 22, 12));
  });

  afterEach(() => {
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

function luminance(hex: string): number {
  const channels = [1, 3, 5].map((index) => parseInt(hex.slice(index, index + 2), 16) / 255);
  const [r, g, b] = channels.map((channel) =>
    channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4,
  );
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [lighter, darker] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (lighter + 0.05) / (darker + 0.05);
}

describe("contraste do tema claro (WCAG AA)", () => {
  const light = themeColors.light;
  const textColors = [
    light.text,
    light.muted,
    light.primaryText,
    light.success,
    light.warning,
    light.danger,
    light.placeholder,
  ];

  it("textos têm pelo menos 4,5:1 sobre fundo, cartão e item selecionado", async () => {
    for (const color of textColors) {
      for (const background of [light.background, light.surface, light.selectedSurface]) {
        expect(contrast(color, background)).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it("bordas de cartões e campos têm pelo menos 3:1", async () => {
    expect(contrast(light.border, light.surface)).toBeGreaterThanOrEqual(3);
    expect(contrast(light.inputBorder, light.surface)).toBeGreaterThanOrEqual(3);
  });

  it("texto sobre o botão destrutivo tem pelo menos 4,5:1 nos dois temas", async () => {
    expect(contrast(light.onDanger, light.dangerBackground)).toBeGreaterThanOrEqual(4.5);
    const dark = themeColors.dark;
    expect(contrast(dark.onDanger, dark.dangerBackground)).toBeGreaterThanOrEqual(4.5);
  });

  it("texto sobre o botão primário e desabilitado têm pelo menos 4,5:1", async () => {
    expect(contrast(light.onPrimary, light.primary)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(light.disabledText, light.disabledBackground)).toBeGreaterThanOrEqual(4.5);
  });
});

describe("SaleDetailModal", () => {
  it("editar venda com pagamento mostra aviso na tela e não abre edição", async () => {
    const onEdit = jest.fn();
    const sale: Sale = {
      id: "venda-1",
      items: [
        {
          productId: "produto-1",
          variantId: null,
          variantLabel: null,
          quantity: 1,
          unitPrice: 189.9,
          total: 189.9,
        },
      ],
      productId: "produto-1",
      quantity: 1,
      total: 189.9,
      payment: "Fiado",
      date: "2026-12-22T12:00:00.000Z",
      customerId: "cliente-1",
      dueDate: "2027-01-29",
      amountPaid: 80,
      payments: [{ id: "pag-1", amount: 80, method: "Pix", paidAt: "2026-12-22T12:00:00.000Z" }],
    };
    await render(
      <SaleDetailModal
        sale={sale}
        isDark={false}
        onClose={jest.fn()}
        onEdit={onEdit}
        onDelete={jest.fn()}
        onRegisterPayment={jest.fn(async () => ({ remaining: 109.9, pending: false }))}
      />,
    );
    await fireEvent.press(screen.getByLabelText("Editar venda", { includeHiddenElements: true }));
    expect(onEdit).not.toHaveBeenCalled();
    expect(screen.getByTestId("sale-edit-feedback", { includeHiddenElements: true })).toBeTruthy();
    // Banner na tela + toast: o motivo não depende de um só caminho.
    expect(
      screen.getAllByText(/já tem pagamentos registrados e não pode ser editada/, {
        includeHiddenElements: true,
      }).length,
    ).toBeGreaterThanOrEqual(2);
  });

  it("reabrir o detalhe começa com registrar pagamento fechado e fechar dispensa o teclado", async () => {
    const dismiss = jest.spyOn(Keyboard, "dismiss").mockImplementation(() => undefined);
    const sale: Sale = {
      id: "venda-2",
      items: [
        {
          productId: "produto-1",
          variantId: null,
          variantLabel: null,
          quantity: 1,
          unitPrice: 100,
          total: 100,
        },
      ],
      productId: "produto-1",
      quantity: 1,
      total: 100,
      payment: "Fiado",
      date: "2026-12-22T12:00:00.000Z",
      customerId: "cliente-1",
      dueDate: "2027-01-29",
      amountPaid: 0,
      payments: [],
    };
    const props = {
      isDark: false,
      onClose: jest.fn(),
      onEdit: jest.fn(),
      onDelete: jest.fn(),
      onRegisterPayment: jest.fn(async () => ({ remaining: 0, pending: false })),
    };
    const view = await render(<SaleDetailModal sale={sale} {...props} />);
    await fireEvent.press(screen.getByText("Registrar pagamento", { includeHiddenElements: true }));
    expect(screen.getByText(/Valor recebido/, { includeHiddenElements: true })).toBeTruthy();
    // Fecha (sale some) e reabre a mesma venda: formulário fechado.
    await view.rerender(<SaleDetailModal sale={undefined} {...props} />);
    await view.rerender(<SaleDetailModal sale={sale} {...props} />);
    expect(screen.queryByText(/Valor recebido/, { includeHiddenElements: true })).toBeNull();
    expect(screen.getByText("Registrar pagamento", { includeHiddenElements: true })).toBeTruthy();
    // Fechar dispensa o teclado: foco não volta para a busca atrás.
    await fireEvent.press(
      screen.getByLabelText("Fechar detalhes", { includeHiddenElements: true }),
    );
    expect(dismiss).toHaveBeenCalled();
    expect(props.onClose).toHaveBeenCalledTimes(1);
    dismiss.mockRestore();
  });

  it("pagamento offline mostra selo no detalhe/histórico e sucesso avisa que será enviado", async () => {
    const sale: Sale = {
      id: "venda-3",
      items: [
        {
          productId: "produto-1",
          variantId: null,
          variantLabel: null,
          quantity: 1,
          unitPrice: 100,
          total: 100,
        },
      ],
      productId: "produto-1",
      quantity: 1,
      total: 100,
      payment: "Fiado",
      date: "2026-12-22T12:00:00.000Z",
      customerId: "cliente-1",
      dueDate: "2027-01-29",
      amountPaid: 60,
      payments: [
        {
          id: "pag-pendente",
          amount: 60,
          method: "Pix",
          paidAt: "2026-12-24T12:00:00.000Z",
          pending: true,
        },
      ],
    };
    const onClose = jest.fn();
    await render(
      <SaleDetailModal
        sale={sale}
        isDark={false}
        onClose={onClose}
        onEdit={jest.fn()}
        onDelete={jest.fn()}
        onRegisterPayment={jest.fn(async () => ({ remaining: 0, pending: true }))}
      />,
    );
    // Aviso no detalhe + selo na linha do histórico de pagamentos.
    expect(
      screen.getByTestId("sale-pending-payment", { includeHiddenElements: true }),
    ).toBeTruthy();
    expect(
      screen.getByText("Pendente de sincronização", { includeHiddenElements: true }),
    ).toBeTruthy();
    // Registrar o restante offline: sucesso avisa que será enviado e
    // o detalhe continua aberto (não fecha como na quitação online).
    await fireEvent.press(screen.getByText("Registrar pagamento", { includeHiddenElements: true }));
    await fireEvent.press(
      screen.getByLabelText("Confirmar pagamento", { includeHiddenElements: true }),
    );
    expect(
      await screen.findByText(/Pagamento registrado sem conexão: será enviado/, {
        includeHiddenElements: true,
      }),
    ).toBeTruthy();
    expect(onClose).not.toHaveBeenCalled();
  });
});
