/**
 * Fila de sincronização offline (Fase 3b).
 *
 * Toda mutação registrada sem conexão vira uma operação persistente
 * (SQLite, ver outboxDb.ts) e é aplicada na cópia local na hora.
 * Quando a conexão volta, as operações são enviadas em ordem (FIFO
 * por loja, respeitando dependência) e só saem da fila quando o
 * servidor confirma — ou quando a usuária descarta um conflito
 * sabendo o que perde. Nada é descartado sozinho.
 *
 * Este módulo é a lógica pura (tipos, backoff, classificação de erro,
 * ordem de envio); o armazenamento e o envio em si ficam no AppStore
 * e no adaptador SQLite, para a lógica ser testável sem aparelho.
 */

export type OutboxOperationType = "sale" | "customer" | "sale_payment" | "finance_entry";

export type OutboxStatus = "pending" | "syncing" | "conflict";

export type OutboxOperation = {
  /** UUID local da operação (também é a chave de idempotência). */
  id: string;
  storeId: string;
  userId: string;
  type: OutboxOperationType;
  /** JSON completo do que será enviado ao servidor. */
  payload: Record<string, unknown>;
  /** Operação que precisa sincronizar antes (ex.: cliente da venda). */
  dependsOn?: string | null;
  status: OutboxStatus;
  attempts: number;
  /** Epoch ms da próxima tentativa automática (backoff). */
  nextRetryAt: number;
  /** Motivo em português quando vira conflito. */
  lastError?: string | null;
  createdAt: number;
};

/** Rótulo curto da operação para a tela de pendências. */
export function outboxOperationLabel(type: OutboxOperationType): string {
  switch (type) {
    case "sale":
      return "Venda";
    case "customer":
      return "Cliente";
    case "sale_payment":
      return "Pagamento a prazo";
    case "finance_entry":
      return "Movimentação";
  }
}

/**
 * Backoff exponencial com teto: 5s, 15s, 45s, 2min, 5min e para aí.
 * Falha de rede não pode virar martelada no servidor nem drenar bateria.
 */
const BACKOFF_MS = [5_000, 15_000, 45_000, 120_000, 300_000];

export function backoffDelayMs(attempts: number): number {
  const index = Math.min(Math.max(attempts, 1), BACKOFF_MS.length) - 1;
  return BACKOFF_MS[index];
}

/**
 * Falha de rede/timeout (tentar de novo depois) versus erro de
 * validação do servidor (conflito visível, sem retry automático).
 * A distinção é o coração da fila: rede é passageira, validação não
 * muda sozinha.
 */
export function isNetworkError(error: unknown): boolean {
  const candidate = error as { code?: string; message?: string; name?: string } | null;
  const message = (candidate?.message ?? "").toLowerCase();
  return (
    candidate?.name === "AbortError" ||
    message.includes("network") ||
    message.includes("fetch") ||
    message.includes("offline") ||
    message.includes("timeout") ||
    message.includes("abort") ||
    message.includes("demorou demais") ||
    message.includes("failed to connect") ||
    message.includes("connection") ||
    // Sem rede o fetch também falha por DNS/host inalcançável,
    // dependendo da plataforma (emulador em modo avião, por exemplo).
    message.includes("unable to resolve host") ||
    message.includes("no internet") ||
    message.includes("network unavailable") ||
    message.includes("err_internet_disconnected") ||
    message.includes("err_network") ||
    message.includes("enotfound") ||
    message.includes("eai_again")
  );
}

/**
 * Migration 0013 ainda não aplicada: a função/coluna nova não existe
 * no servidor. Online, o app cai para a assinatura antiga; na fila,
 * vira conflito nomeando a migration (não adianta tentar de novo
 * sozinho enquanto ela não for aplicada).
 */
export function isMissingOfflineSchema(error: unknown): boolean {
  const candidate = error as { code?: string; message?: string } | null;
  const code = candidate?.code ?? "";
  const message = candidate?.message ?? "";
  return (
    code === "PGRST202" ||
    code === "PGRST204" ||
    code === "42703" ||
    code === "42883" ||
    /could not find the function|schema cache|column .* does not exist|function .* does not exist/i.test(
      message,
    )
  );
}

/**
 * Próxima operação enviável: a mais antiga pendente cuja dependência
 * já saiu da fila (sincronizou) e cujo backoff já venceu. Conflito
 * não bloqueia as outras lojas nem operações independentes, mas uma
 * operação que depende de um conflito espera a resolução dela.
 */
export function nextSendableOperation(
  operations: OutboxOperation[],
  now: number,
): OutboxOperation | undefined {
  const idsInQueue = new Set(operations.map((operation) => operation.id));
  return [...operations]
    .filter((operation) => operation.status === "pending")
    .sort((a, b) => a.createdAt - b.createdAt)
    .find(
      (operation) =>
        operation.nextRetryAt <= now &&
        (!operation.dependsOn || !idsInQueue.has(operation.dependsOn)),
    );
}

/** Pendências que contam para o indicador e para bloquear o logout. */
export function pendingCount(operations: OutboxOperation[]): number {
  return operations.length;
}

export function conflictCount(operations: OutboxOperation[]): number {
  return operations.filter((operation) => operation.status === "conflict").length;
}
