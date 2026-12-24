/**
 * Fila de sincronização local-first (Fase 3b + transparência).
 *
 * Toda criação/edição salva primeiro no aparelho: vira uma operação
 * persistente (SQLite, ver outboxDb.ts), é aplicada na cópia local na
 * hora e sincroniza em segundo plano imediatamente quando há conexão
 * — mesmo online, a tela não espera a ida e volta ao servidor.
 * Edição/exclusão só começam online (restrição aprovada); criações do
 * escopo offline seguem funcionando sem conexão. As operações são
 * enviadas em ordem (FIFO por loja, respeitando dependência) e só
 * saem da fila quando o servidor confirma — ou quando a usuária
 * descarta um conflito sabendo o que perde. Nada é descartado sozinho.
 *
 * Transparência: se sincronizar rápido, selo e faixa de pendente não
 * aparecem. Eles só surgem quando a pendência é real para a usuária:
 * offline, falha de envio, conflito ou demora além do limiar abaixo.
 *
 * Este módulo é a lógica pura (tipos, backoff, classificação de erro,
 * ordem de envio, visibilidade); o armazenamento e o envio em si
 * ficam no AppStore e no adaptador SQLite, para a lógica ser
 * testável sem aparelho.
 */

export type OutboxOperationType =
  | "sale"
  | "customer"
  | "sale_payment"
  | "finance_entry"
  | "product"
  | "product_delete"
  | "customer_update"
  | "customer_delete"
  | "sale_update"
  | "sale_delete"
  | "finance_entry_update"
  | "finance_entry_delete"
  | "store_name"
  | "store_logo"
  | "catalog_settings";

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
  dependsOn?: string | string[] | null;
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
    case "product":
      return "Produto";
    case "product_delete":
      return "Excluir produto";
    case "customer_update":
      return "Editar cliente";
    case "customer_delete":
      return "Excluir cliente";
    case "sale_update":
      return "Editar venda";
    case "sale_delete":
      return "Excluir venda";
    case "finance_entry_update":
      return "Editar movimentação";
    case "finance_entry_delete":
      return "Excluir movimentação";
    case "store_name":
      return "Nome da loja";
    case "store_logo":
      return "Logo da loja";
    case "catalog_settings":
      return "Catálogo";
  }
}

/**
 * Limiar de transparência: sincronização que confirma antes disso
 * não mostra selo nem faixa — para a usuária, salvou e pronto.
 * Passou do limiar (rede lenta, servidor demorando), a pendência
 * aparece, porque agora existe algo que ela precisa saber.
 */
export const PENDING_VISIBILITY_THRESHOLD_MS = 8_000;

/**
 * A pendência deve aparecer (selo/faixa)? Offline, conflito e falha
 * de envio aparecem na hora; online e sem falha, só depois do limiar.
 * O bloqueio de logout NÃO usa isto: pendência real bloqueia sempre,
 * mesmo invisível (ver pendingCount).
 */
export function isOperationVisible(
  operation: OutboxOperation,
  now: number,
  isOnline: boolean,
): boolean {
  if (!isOnline) return true;
  if (operation.status === "conflict") return true;
  if (operation.attempts > 0) return true;
  return now - operation.createdAt >= PENDING_VISIBILITY_THRESHOLD_MS;
}

/** Operações visíveis agora (selo, faixa e lista de pendências). */
export function visibleOperations(
  operations: OutboxOperation[],
  now: number,
  isOnline: boolean,
): OutboxOperation[] {
  return operations.filter((operation) => isOperationVisible(operation, now, isOnline));
}

/** Contagem que a faixa mostra: só pendência visível. */
export function visiblePendingCount(
  operations: OutboxOperation[],
  now: number,
  isOnline: boolean,
): number {
  return visibleOperations(operations, now, isOnline).length;
}

/**
 * Instante em que a próxima operação invisível cruza o limiar, para a
 * UI agendar um único redesenho em vez de ficar em polling.
 */
export function nextVisibilityAt(
  operations: OutboxOperation[],
  now: number,
  isOnline: boolean,
): number | undefined {
  if (!isOnline) return undefined;
  const future = operations
    .filter((operation) => !isOperationVisible(operation, now, isOnline))
    .map((operation) => operation.createdAt + PENDING_VISIBILITY_THRESHOLD_MS)
    .filter((at) => at > now)
    .sort((a, b) => a - b);
  return future[0];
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

/** Dependências normalizadas (string antiga ou lista nova). */
export function operationDependencies(operation: OutboxOperation): string[] {
  if (!operation.dependsOn) return [];
  return Array.isArray(operation.dependsOn) ? operation.dependsOn : [operation.dependsOn];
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
  const dependenciesOf = operationDependencies;
  return [...operations]
    .filter((operation) => operation.status === "pending")
    .sort((a, b) => a.createdAt - b.createdAt)
    .find(
      (operation) =>
        operation.nextRetryAt <= now &&
        dependenciesOf(operation).every((id) => !idsInQueue.has(id)),
    );
}

/** Pendências reais: contam para bloquear o logout, mesmo invisíveis. */
export function pendingCount(operations: OutboxOperation[]): number {
  return operations.length;
}

export function conflictCount(operations: OutboxOperation[]): number {
  return operations.filter((operation) => operation.status === "conflict").length;
}
