import {
  backoffDelayMs,
  conflictCount,
  isMissingOfflineSchema,
  isNetworkError,
  isOperationVisible,
  nextSendableOperation,
  nextVisibilityAt,
  outboxOperationLabel,
  PENDING_VISIBILITY_THRESHOLD_MS,
  pendingCount,
  visibleOperations,
  visiblePendingCount,
  type OutboxOperation,
} from "../lib/outbox";

function operation(partial: Partial<OutboxOperation>): OutboxOperation {
  return {
    id: "op-1",
    storeId: "loja-1",
    userId: "user-1",
    type: "sale",
    payload: {},
    status: "pending",
    attempts: 0,
    nextRetryAt: 0,
    createdAt: 1,
    ...partial,
  };
}

describe("fila offline (Fase 3b)", () => {
  it("backoff cresce e para no teto de 5 minutos", () => {
    expect(backoffDelayMs(1)).toBe(5_000);
    expect(backoffDelayMs(2)).toBe(15_000);
    expect(backoffDelayMs(3)).toBe(45_000);
    expect(backoffDelayMs(4)).toBe(120_000);
    expect(backoffDelayMs(5)).toBe(300_000);
    expect(backoffDelayMs(99)).toBe(300_000);
  });

  it("separa falha de rede de erro de validação", () => {
    expect(isNetworkError(new Error("Network request failed"))).toBe(true);
    expect(isNetworkError(new Error("A conexão demorou demais (timeout de rede)."))).toBe(true);
    expect(isNetworkError(new Error("Estoque insuficiente de Vestido."))).toBe(false);
    expect(isNetworkError({ code: "P0001", message: "Cliente não encontrado." })).toBe(false);
  });

  it("reconhece migration 0013 ausente", () => {
    expect(isMissingOfflineSchema({ code: "PGRST202", message: "function not found" })).toBe(true);
    expect(
      isMissingOfflineSchema({ message: "Could not find the function in the schema cache" }),
    ).toBe(true);
    expect(isMissingOfflineSchema(new Error("Estoque insuficiente."))).toBe(false);
  });

  it("envia em ordem, respeitando dependência e backoff", () => {
    const customer = operation({ id: "cliente", type: "customer", createdAt: 1 });
    const sale = operation({ id: "venda", createdAt: 2, dependsOn: "cliente" });
    const entry = operation({ id: "mov", type: "finance_entry", createdAt: 3 });
    expect(nextSendableOperation([sale, entry, customer], 10)?.id).toBe("cliente");
    // Cliente sincronizou (saiu da fila): a venda destrava.
    expect(nextSendableOperation([sale, entry], 10)?.id).toBe("venda");
    // Backoff ainda não venceu: pula para a próxima independente.
    const waiting = operation({ id: "venda", createdAt: 2, nextRetryAt: 1_000 });
    expect(nextSendableOperation([waiting, entry], 10)?.id).toBe("mov");
  });

  it("conflito não é enviado de novo sozinho nem bloqueia independentes", () => {
    const conflict = operation({ id: "conflito", status: "conflict", createdAt: 1 });
    const dependent = operation({ id: "dependente", createdAt: 2, dependsOn: "conflito" });
    const independent = operation({ id: "livre", type: "finance_entry", createdAt: 3 });
    expect(nextSendableOperation([conflict, dependent, independent], 10)?.id).toBe("livre");
    expect(nextSendableOperation([conflict, dependent], 10)).toBeUndefined();
    expect(conflictCount([conflict, independent])).toBe(1);
    expect(pendingCount([conflict, independent])).toBe(2);
  });

  it("rótulos em português, sem 'fiado' visível", () => {
    expect(outboxOperationLabel("sale")).toBe("Venda");
    expect(outboxOperationLabel("customer")).toBe("Cliente");
    expect(outboxOperationLabel("sale_payment")).toBe("Pagamento a prazo");
    expect(outboxOperationLabel("finance_entry")).toBe("Movimentação");
    expect(outboxOperationLabel("product")).toBe("Produto");
    expect(outboxOperationLabel("product_delete")).toBe("Excluir produto");
    expect(outboxOperationLabel("customer_update")).toBe("Editar cliente");
    expect(outboxOperationLabel("sale_update")).toBe("Editar venda");
    expect(outboxOperationLabel("catalog_settings")).toBe("Catálogo");
    expect(outboxOperationLabel("customer_delete")).toBe("Excluir cliente");
    expect(outboxOperationLabel("sale_delete")).toBe("Excluir venda");
    expect(outboxOperationLabel("finance_entry_update")).toBe("Editar movimentação");
    expect(outboxOperationLabel("finance_entry_delete")).toBe("Excluir movimentação");
    expect(outboxOperationLabel("store_name")).toBe("Nome da loja");
    expect(outboxOperationLabel("store_logo")).toBe("Logo da loja");
  });

  it("transparência: online rápido não mostra; limiar, falha, conflito e offline mostram", () => {
    const createdAt = 100_000;
    const fresh = operation({ createdAt });
    // Online, recém-criada e sem falha: invisível.
    expect(isOperationVisible(fresh, createdAt + 1_000, true)).toBe(false);
    expect(isOperationVisible(fresh, createdAt + PENDING_VISIBILITY_THRESHOLD_MS - 1, true)).toBe(
      false,
    );
    // Cruzou o limiar sem confirmar: aparece.
    expect(isOperationVisible(fresh, createdAt + PENDING_VISIBILITY_THRESHOLD_MS, true)).toBe(true);
    // Offline aparece na hora, mesmo recém-criada.
    expect(isOperationVisible(fresh, createdAt, false)).toBe(true);
    // Falha de envio (tentativa registrada) aparece na hora.
    expect(isOperationVisible(operation({ createdAt, attempts: 1 }), createdAt, true)).toBe(true);
    // Conflito sempre aparece.
    expect(isOperationVisible(operation({ createdAt, status: "conflict" }), createdAt, true)).toBe(
      true,
    );
    // Contagem visível ignora a invisível; a real (logout) conta todas.
    const old = operation({ id: "velha", createdAt: 0 });
    expect(visibleOperations([fresh, old], createdAt, true)).toEqual([old]);
    expect(visiblePendingCount([fresh, old], createdAt, true)).toBe(1);
    expect(pendingCount([fresh, old])).toBe(2);
  });

  it("nextVisibilityAt agenda o cruzamento do limiar sem polling", () => {
    const fresh = operation({ createdAt: 100_000 });
    expect(nextVisibilityAt([fresh], 101_000, true)).toBe(
      100_000 + PENDING_VISIBILITY_THRESHOLD_MS,
    );
    expect(nextVisibilityAt([fresh], 101_000, false)).toBeUndefined();
    expect(nextVisibilityAt([], 101_000, true)).toBeUndefined();
  });

  it("dependências múltiplas: venda espera cliente e produto", () => {
    const customer = operation({ id: "cliente", type: "customer", createdAt: 1 });
    const product = operation({ id: "produto", type: "product", createdAt: 2 });
    const sale = operation({ id: "venda", createdAt: 3, dependsOn: ["cliente", "produto"] });
    expect(nextSendableOperation([sale, product, customer], 10)?.id).toBe("cliente");
    expect(nextSendableOperation([sale, product], 10)?.id).toBe("produto");
    expect(nextSendableOperation([sale], 10)?.id).toBe("venda");
  });
});
