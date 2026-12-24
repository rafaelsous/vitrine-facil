/**
 * Recibo da venda em HTML para o expo-print gerar o PDF
 * (lógica pura/testável). Sem recurso externo: CSS embutido, marca
 * violeta do app e todo texto do usuário escapado.
 */
import { money, slugify } from "./format";
import { csvDate } from "./exportCsv";
import { RECEIVABLE_STATUS_LABEL, isFiado, receivableStatus, saleBalance } from "./receivables";

export type ReceiptItem = {
  name: string;
  variantLabel?: string | null;
  quantity: number;
  unitPrice: number;
  total: number;
};

export type ReceiptSale = {
  total: number;
  payment: string;
  date: string;
  dueDate?: string | null;
  amountPaid: number;
};

export type ReceiptData = {
  storeName: string;
  customerName?: string | null;
  customerPhone?: string | null;
  sale: ReceiptSale;
  items: ReceiptItem[];
  today?: Date;
};

/** Escapa texto do usuário para entrar no HTML sem quebrar o recibo. */
export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function row(label: string, value: string, strong = false): string {
  const weight = strong ? "700" : "400";
  return `<tr><td class="label">${escapeHtml(label)}</td><td class="value" style="font-weight:${weight}">${escapeHtml(value)}</td></tr>`;
}

/** HTML completo do recibo (página A4 no expo-print). */
export function buildReceiptHtml(data: ReceiptData): string {
  const { sale } = data;
  const fiado = isFiado(sale);
  const balance = saleBalance(sale);
  const status = RECEIVABLE_STATUS_LABEL[receivableStatus(sale, data.today)];

  const itemRows = data.items
    .map(
      (item) => `<tr>
        <td>${escapeHtml(item.name)}${item.variantLabel ? ` · Tam. ${escapeHtml(item.variantLabel)}` : ""}</td>
        <td class="num">${item.quantity}</td>
        <td class="num">${escapeHtml(money(item.unitPrice))}</td>
        <td class="num">${escapeHtml(money(item.total))}</td>
      </tr>`,
    )
    .join("");

  const paymentRows = fiado
    ? [
        row("Forma de pagamento", "A prazo"),
        row("Situação", status),
        ...(sale.dueDate ? [row("Vencimento", csvDate(sale.dueDate))] : []),
        row("Valor pago", money(sale.amountPaid)),
        row("Saldo a receber", money(balance), true),
      ].join("")
    : [row("Forma de pagamento", sale.payment), row("Situação", "Pago")].join("");

  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="utf-8" />
<style>
  body { font-family: sans-serif; color: #1e293b; margin: 40px; }
  .brand { color: #5b21b6; font-size: 26px; font-weight: 700; margin: 0; }
  .subtitle { color: #64748b; font-size: 13px; margin: 4px 0 24px; }
  table { width: 100%; border-collapse: collapse; font-size: 14px; }
  th { text-align: left; color: #5b21b6; border-bottom: 2px solid #5b21b6; padding: 8px 4px; }
  td { padding: 8px 4px; border-bottom: 1px solid #e2e8f0; vertical-align: top; }
  .num { text-align: right; white-space: nowrap; }
  th.num { text-align: right; }
  .summary { margin-top: 20px; }
  .summary td { border-bottom: none; padding: 4px; }
  .label { color: #64748b; }
  .value { text-align: right; }
  .total { font-size: 18px; font-weight: 700; color: #5b21b6; }
  .footer { margin-top: 32px; color: #64748b; font-size: 12px; text-align: center; }
</style>
</head>
<body>
  <p class="brand">${escapeHtml(data.storeName)}</p>
  <p class="subtitle">Recibo de venda · ${escapeHtml(csvDate(sale.date))}</p>
  <table class="summary">
    ${row("Cliente", data.customerName?.trim() ? data.customerName : "Sem cliente")}
    ${data.customerPhone ? row("Telefone / WhatsApp", data.customerPhone) : ""}
  </table>
  <table>
    <tr><th>Produto</th><th class="num">Qtd.</th><th class="num">Preço</th><th class="num">Subtotal</th></tr>
    ${itemRows}
  </table>
  <table class="summary">
    ${row("Total da venda", money(sale.total), true)}
    ${paymentRows}
  </table>
  <p class="footer">Obrigado pela compra! Recibo gerado pelo Vitrine Fácil.</p>
</body>
</html>`;
}

/** Nome do arquivo do recibo: recibo-<loja>-<aaaa-mm-dd>.pdf */
export function receiptFileName(storeName: string, saleDate: string): string {
  const slug = slugify(storeName);
  const date = csvDate(saleDate).split("/").reverse().join("-");
  const storePart = slug ? `-${slug}` : "";
  return `recibo${storePart}-${date || "venda"}.pdf`;
}
