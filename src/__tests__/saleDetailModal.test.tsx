import { fireEvent, render, screen } from "@testing-library/react-native";
import { Keyboard } from "react-native";

import { SaleDetailModal } from "../components/DetailModals";
import type { Sale } from "../store/AppStore";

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
