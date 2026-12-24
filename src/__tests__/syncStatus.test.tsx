import { fireEvent, render } from "@testing-library/react-native";

import { isSyncStatusBarVisible, SyncStatusBar } from "../components/SyncStatus";
import type { OutboxOperation } from "../lib/outbox";

jest.mock("../lib/confirm", () => ({
  confirmAction: jest.fn(async () => true),
}));

const globalMock = globalThis as {
  __mockApp?: Record<string, unknown>;
  __mockSafeAreaInsets?: { top: number; bottom: number; left: number; right: number };
};

function operation(partial: Partial<OutboxOperation>): OutboxOperation {
  return {
    id: "op-1",
    storeId: "loja-1",
    userId: "user-1",
    type: "sale",
    payload: { sale: { total: 149.9 } },
    status: "pending",
    attempts: 0,
    nextRetryAt: 0,
    createdAt: 1,
    ...partial,
  };
}

describe("faixa de sincronização offline", () => {
  afterEach(() => {
    globalMock.__mockApp = undefined;
    globalMock.__mockSafeAreaInsets = undefined;
  });

  it("faixa respeita a safe area superior sem ficar atrás da barra de status", async () => {
    globalMock.__mockSafeAreaInsets = { top: 36, bottom: 0, left: 0, right: 0 };
    globalMock.__mockApp = { isOnline: false, pendingOperations: [], pendingCount: 0 };
    const screen = await render(<SyncStatusBar />);
    const banner = screen.getByLabelText(/Toque para ver as pendências/);
    expect(banner.props.style).toMatchObject({ paddingTop: 44, paddingBottom: 8 });
    expect(isSyncStatusBarVisible(false, 0)).toBe(true);
    expect(isSyncStatusBarVisible(true, 1)).toBe(true);
    expect(isSyncStatusBarVisible(true, 0)).toBe(false);
  });

  it("online e sem pendência não aparece", async () => {
    const screen = await render(<SyncStatusBar />);
    expect(screen.queryByText(/Sem conexão/)).toBeNull();
    expect(screen.queryByText(/pendente/)).toBeNull();
  });

  it("sem conexão com pendência mostra a faixa e abre a lista", async () => {
    globalMock.__mockApp = {
      isOnline: false,
      pendingOperations: [operation({})],
      pendingCount: 1,
      conflictCount: 0,
    };
    const screen = await render(<SyncStatusBar />);
    expect(screen.getByText(/Sem conexão · 1 registro pendente/)).toBeTruthy();
    await fireEvent.press(screen.getByLabelText(/Toque para ver as pendências/));
    expect(screen.getByText("Pendências de sincronização")).toBeTruthy();
    expect(screen.getByText(/Venda/)).toBeTruthy();
    expect(screen.getByText("Aguardando conexão")).toBeTruthy();
    expect(screen.getByText("Sincronizar agora")).toBeTruthy();
  });

  it("conflito aparece com motivo e ações de tentar/descartar", async () => {
    globalMock.__mockApp = {
      isOnline: true,
      pendingOperations: [operation({ status: "conflict", lastError: "Motivo em português." })],
      pendingCount: 1,
      conflictCount: 1,
    };
    const screen = await render(<SyncStatusBar />);
    expect(screen.getByText(/1 registro precisa de atenção/)).toBeTruthy();
    await fireEvent.press(screen.getByLabelText(/Toque para ver as pendências/));
    expect(screen.getByText("Precisa de atenção")).toBeTruthy();
    expect(screen.getByText("Motivo em português.")).toBeTruthy();
    expect(screen.getByText("Tentar agora")).toBeTruthy();
    expect(screen.getByText("Descartar")).toBeTruthy();
  });

  it("offline desabilita sincronizar/tentar agora com motivo visível, sem disparar", async () => {
    const syncNow = jest.fn(async () => undefined);
    const retryOperation = jest.fn(async () => undefined);
    globalMock.__mockApp = {
      isOnline: false,
      syncNow,
      retryOperation,
      pendingOperations: [operation({ status: "conflict", lastError: "Motivo em português." })],
      pendingCount: 1,
      conflictCount: 1,
    };
    const screen = await render(<SyncStatusBar />);
    await fireEvent.press(screen.getByLabelText(/Toque para ver as pendências/));
    // Motivo escrito junto dos dois botões (padrão das ações offline).
    expect(screen.getAllByText("Precisa de conexão")).toHaveLength(2);
    expect(screen.getByLabelText("Sincronizar agora").props.accessibilityState).toMatchObject({
      disabled: true,
    });
    expect(screen.getByLabelText("Tentar agora").props.accessibilityState).toMatchObject({
      disabled: true,
    });
    await fireEvent.press(screen.getByText("Sincronizar agora"));
    await fireEvent.press(screen.getByText("Tentar agora"));
    expect(syncNow).not.toHaveBeenCalled();
    expect(retryOperation).not.toHaveBeenCalled();
    // Descartar continua ativo offline (ação local).
    expect(screen.getByLabelText("Descartar").props.accessibilityState).toMatchObject({
      disabled: false,
    });
  });

  it("sincronizando e resumos de todos os tipos", async () => {
    const syncNow = jest.fn(async () => undefined);
    const retryOperation = jest.fn(async () => undefined);
    const discardOperation = jest.fn(async () => undefined);
    globalMock.__mockApp = {
      isOnline: true,
      isSyncing: true,
      syncNow,
      retryOperation,
      discardOperation,
      pendingCount: 4,
      conflictCount: 1,
      pendingOperations: [
        operation({ id: "c", type: "customer", payload: { customer: { name: "Ana" } } }),
        operation({ id: "p", type: "sale_payment", payload: { amount: 50 } }),
        operation({
          id: "e",
          type: "finance_entry",
          payload: { entry: { description: "Frete", amount: 60 } },
          status: "conflict",
          lastError: "Motivo.",
        }),
        operation({ id: "s", status: "syncing" }),
      ],
    };
    const screen = await render(<SyncStatusBar />);
    await fireEvent.press(screen.getByLabelText(/Toque para ver as pendências/));
    expect(screen.getByText(/Cliente Ana/)).toBeTruthy();
    expect(screen.getByText(/Pagamento a prazo/)).toBeTruthy();
    expect(screen.getByText(/Movimentação Frete/)).toBeTruthy();
    expect(screen.getByText("Enviando…")).toBeTruthy();
    await fireEvent.press(screen.getByText("Tentar agora"));
    expect(retryOperation).toHaveBeenCalledWith("e");
    await fireEvent.press(screen.getByText("Descartar"));
    expect(discardOperation).toHaveBeenCalledWith("e");
    await fireEvent.press(screen.getByText("Sincronizando…"));
    expect(syncNow).toHaveBeenCalled();
    await fireEvent.press(screen.getByLabelText("Fechar pendências"));
  });

  it("online com pendência aguardando envio", async () => {
    globalMock.__mockApp = {
      isOnline: true,
      pendingOperations: [operation({})],
      pendingCount: 1,
      conflictCount: 0,
    };
    const screen = await render(<SyncStatusBar />);
    expect(screen.getByText(/1 registro pendente de sincronização/)).toBeTruthy();
    await fireEvent.press(screen.getByLabelText(/Toque para ver as pendências/));
    expect(screen.getByText("Aguardando envio")).toBeTruthy();
  });
});
