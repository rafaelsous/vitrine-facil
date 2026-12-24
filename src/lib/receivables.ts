/** Contas a receber (vendas a prazo): saldo, status e totais. Lógica pura/testável. */

export type ReceivableSale = {
  payment: string;
  total: number;
  amountPaid: number;
  dueDate?: string | null;
  customerId?: string | null;
};

export type ReceivableStatus = "pago" | "a-receber" | "parcial" | "vencido";

/**
 * Motivo pelo qual a venda não pode ser editada, ou null se pode.
 * Venda a prazo com pagamentos registrados (parcial/total) é bloqueada
 * também no banco (update_sale_items); a UI usa isto para explicar
 * antes de abrir o formulário, em vez de deixar salvar e falhar.
 */
export function saleEditBlockedReason(sale: { payments: readonly unknown[] }): string | null {
  if (sale.payments.length === 0) return null;
  return "Esta venda já tem pagamentos registrados e não pode ser editada. Para corrigir, exclua a venda e registre novamente.";
}

export function isFiado(sale: Pick<ReceivableSale, "payment">): boolean {
  return sale.payment.trim().toLowerCase() === "fiado";
}

/**
 * Rótulo visível da forma de pagamento. O valor gravado continua
 * "Fiado" (banco e RPCs), mas na tela, recibo e CSV aparece
 * "A prazo" — pedido da loja, termo mais profissional.
 */
export function paymentMethodLabel(payment: string): string {
  return payment.trim().toLowerCase() === "fiado" ? "A prazo" : payment;
}

/** Saldo em aberto da venda (0 quando quitada ou não é a prazo). */
export function saleBalance(sale: ReceivableSale): number {
  if (!isFiado(sale)) return 0;
  return Math.max(0, Math.round((sale.total - sale.amountPaid) * 100) / 100);
}

function startOfDay(date: Date): number {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

/** Vencido: venda a prazo em aberto com vencimento antes de hoje. */
export function isOverdue(sale: ReceivableSale, today = new Date()): boolean {
  if (saleBalance(sale) <= 0 || !sale.dueDate) return false;
  const due = new Date(`${sale.dueDate}T00:00:00`);
  return startOfDay(due) < startOfDay(today);
}

export function receivableStatus(sale: ReceivableSale, today = new Date()): ReceivableStatus {
  if (saleBalance(sale) <= 0) return "pago";
  if (isOverdue(sale, today)) return "vencido";
  return sale.amountPaid > 0 ? "parcial" : "a-receber";
}

export const RECEIVABLE_STATUS_LABEL: Record<ReceivableStatus, string> = {
  pago: "Pago",
  "a-receber": "A receber",
  parcial: "Parcial",
  vencido: "Vencido",
};

export type ReceivablesSummary = {
  /** Total em aberto de todas as vendas a prazo. */
  total: number;
  /** Quantidade de vendas a prazo em aberto. */
  openCount: number;
  /** Total vencido (parte do total em aberto). */
  overdueTotal: number;
  overdueCount: number;
};

export function summarizeReceivables(
  sales: ReceivableSale[],
  today = new Date(),
): ReceivablesSummary {
  const summary: ReceivablesSummary = {
    total: 0,
    openCount: 0,
    overdueTotal: 0,
    overdueCount: 0,
  };
  for (const sale of sales) {
    const balance = saleBalance(sale);
    if (balance <= 0) continue;
    summary.total += balance;
    summary.openCount += 1;
    if (isOverdue(sale, today)) {
      summary.overdueTotal += balance;
      summary.overdueCount += 1;
    }
  }
  summary.total = Math.round(summary.total * 100) / 100;
  summary.overdueTotal = Math.round(summary.overdueTotal * 100) / 100;
  return summary;
}

/** Total a receber de um cliente específico. */
export function customerBalance(sales: ReceivableSale[], customerId: string): number {
  const total = sales
    .filter((sale) => sale.customerId === customerId)
    .reduce((sum, sale) => sum + saleBalance(sale), 0);
  return Math.round(total * 100) / 100;
}

/**
 * A venda tem algo aguardando sincronização: ela mesma registrada
 * offline ou algum pagamento a prazo ainda na fila. A lista de
 * vendas mostra o selo por isto — sem precisar abrir o detalhe.
 */
export function saleHasPendingSync(sale: {
  pending?: boolean;
  payments: readonly { pending?: boolean }[];
}): boolean {
  return sale.pending === true || sale.payments.some((payment) => payment.pending === true);
}
