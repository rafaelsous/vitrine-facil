/**
 * Persistência da fila offline com SQLite simulado em memória:
 * enfileirar, reler (sobrevive a fechar o app), atualizar estado e
 * remover só após confirmação/descarte.
 */

import {
  deleteOutboxOperation,
  insertOutboxOperation,
  loadOutboxOperations,
  updateOutboxOperation,
} from "../lib/outboxDb";
import type { OutboxOperation } from "../lib/outbox";

type Row = Record<string, unknown>;
const mockRows = new Map<string, Row>();

jest.mock("expo-sqlite", () => ({
  openDatabaseAsync: async () => ({
    execAsync: async () => undefined,
    runAsync: async (sql: string, params: unknown[] = []) => {
      if (sql.startsWith("INSERT INTO outbox")) {
        const [
          id,
          store_id,
          user_id,
          type,
          payload,
          depends_on,
          status,
          attempts,
          next_retry_at,
          last_error,
          created_at,
        ] = params;
        mockRows.set(String(id), {
          id,
          store_id,
          user_id,
          type,
          payload,
          depends_on,
          status,
          attempts,
          next_retry_at,
          last_error,
          created_at,
        });
      } else if (sql.startsWith("UPDATE outbox SET status = 'pending'")) {
        mockRows.forEach((row) => {
          if (row.status === "syncing") {
            row.status = "pending";
            row.next_retry_at = 0;
          }
        });
      } else if (sql.startsWith("UPDATE outbox")) {
        const [status, attempts, next_retry_at, last_error, payload, id] = params;
        const row = mockRows.get(String(id));
        if (row) Object.assign(row, { status, attempts, next_retry_at, last_error, payload });
      } else if (sql.startsWith("DELETE FROM outbox")) {
        mockRows.delete(String(params[0]));
      }
    },
    getAllAsync: async (_sql: string, params: unknown[] = []) =>
      [...mockRows.values()]
        .filter((row) => row.user_id === params[0])
        .sort((a, b) => Number(a.created_at) - Number(b.created_at)),
    getFirstAsync: async (_sql: string, params: unknown[] = []) =>
      mockRows.get(String(params[0])) ?? null,
  }),
}));

function operation(partial: Partial<OutboxOperation>): OutboxOperation {
  return {
    id: "op-1",
    storeId: "loja-1",
    userId: "user-1",
    type: "sale",
    payload: { sale: { total: 100 } },
    status: "pending",
    attempts: 0,
    nextRetryAt: 0,
    createdAt: 1,
    ...partial,
  };
}

describe("persistência da fila offline", () => {
  beforeEach(() => mockRows.clear());

  it("enfileira, relê em ordem e filtra por usuário", async () => {
    await insertOutboxOperation(operation({ id: "b", createdAt: 2 }));
    await insertOutboxOperation(operation({ id: "a", createdAt: 1 }));
    await insertOutboxOperation(operation({ id: "outro", userId: "user-2", createdAt: 0 }));
    const loaded = await loadOutboxOperations("user-1");
    expect(loaded.map((item) => item.id)).toEqual(["a", "b"]);
    expect(loaded[0].payload).toEqual({ sale: { total: 100 } });
  });

  it("atualiza estado/backoff/erro e remove após confirmação", async () => {
    await insertOutboxOperation(operation({ id: "a" }));
    await updateOutboxOperation("a", {
      status: "conflict",
      attempts: 2,
      nextRetryAt: 999,
      lastError: "Motivo em português.",
    });
    const [loaded] = await loadOutboxOperations("user-1");
    expect(loaded.status).toBe("conflict");
    expect(loaded.attempts).toBe(2);
    expect(loaded.lastError).toBe("Motivo em português.");
    await deleteOutboxOperation("a");
    expect(await loadOutboxOperations("user-1")).toEqual([]);
  });

  it("dependências múltiplas e payload editado sobrevivem à releitura", async () => {
    await insertOutboxOperation(operation({ id: "venda", dependsOn: ["cliente", "produto"] }));
    await updateOutboxOperation("venda", { payload: { sale: { total: 200 } } });
    const [loaded] = await loadOutboxOperations("user-1");
    expect(loaded.dependsOn).toEqual(["cliente", "produto"]);
    expect(loaded.payload).toEqual({ sale: { total: 200 } });
  });
});
