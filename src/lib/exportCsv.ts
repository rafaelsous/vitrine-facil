/**
 * Exportação dos dados da loja ativa em CSV (lógica pura/testável).
 *
 * Formato pensado para abrir direto no Excel pt-BR: separador ";",
 * BOM UTF-8 no início (acentos corretos), valores monetários como
 * número pt-BR ("1.234,56", sem "R$", para o Excel somar) e datas
 * dd/mm/aaaa. Fotos não vão no CSV (só os dados cadastrais).
 */
import { slugify } from "./format";
import { sortVariantsBySize } from "./sizeOrder";
import {
  RECEIVABLE_STATUS_LABEL,
  paymentMethodLabel,
  receivableStatus,
  saleBalance,
} from "./receivables";

export type ExportProduct = {
  name: string;
  category: string;
  price: number;
  cost: number;
  stock: number;
  lowStockAt: number;
  color?: string | null;
  barcode?: string | null;
  variants: { label: string; stock: number; barcode?: string | null }[];
};

export type ExportCustomer = {
  id: string;
  name: string;
  phone?: string | null;
  notes?: string | null;
};

export type ExportSaleItem = {
  productId: string;
  variantLabel?: string | null;
  quantity: number;
  unitPrice: number;
  total: number;
};

export type ExportSale = {
  items: ExportSaleItem[];
  total: number;
  payment: string;
  date: string;
  customerId?: string | null;
  dueDate?: string | null;
  amountPaid: number;
};

export type ExportFinanceEntry = {
  type: "income" | "expense";
  description: string;
  amount: number;
  date: string;
  saleId?: string | null;
};

/** BOM UTF-8: sem ele o Excel pt-BR abre acentos quebrados. */
export const CSV_BOM = "\uFEFF";

/** Escapa uma célula: aspas quando há ";", aspas ou quebra de linha. */
export function csvCell(value: string | number | null | undefined): string {
  const text = value === null || value === undefined ? "" : String(value);
  if (/[";\r\n]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
  return text;
}

/** Monta o CSV completo (BOM + cabeçalho + linhas, CRLF). */
export function buildCsv(
  headers: string[],
  rows: (string | number | null | undefined)[][],
): string {
  const lines = [headers, ...rows].map((row) => row.map(csvCell).join(";"));
  return `${CSV_BOM}${lines.join("\r\n")}\r\n`;
}

/** Valor monetário como número pt-BR ("1.234,56"), sem símbolo. */
export function csvMoney(value: number): string {
  return value.toLocaleString("pt-BR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

/**
 * Data dd/mm/aaaa. "yyyy-MM-dd" (vencimento) é lida pelas partes, sem
 * fuso; instantes ISO usam a data local do aparelho, como nas telas.
 */
export function csvDate(value?: string | null): string {
  if (!value) return "";
  const plain = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (plain) return `${plain[3]}/${plain[2]}/${plain[1]}`;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const day = String(date.getDate()).padStart(2, "0");
  const month = String(date.getMonth() + 1).padStart(2, "0");
  return `${day}/${month}/${date.getFullYear()}`;
}

/**
 * Uma linha por variação (com o código dela, ou o do produto quando a
 * variação não tem código próprio); produto sem variações, uma linha.
 */
export function productsCsv(products: ExportProduct[]): string {
  const rows = products.flatMap((product) => {
    const base = [product.name, product.category, product.color ?? ""];
    const tail = [csvMoney(product.price), csvMoney(product.cost)];
    if (product.variants.length === 0) {
      return [[...base, "", product.barcode ?? "", ...tail, product.stock, product.lowStockAt]];
    }
    return sortVariantsBySize(product.variants).map((variant) => [
      ...base,
      variant.label,
      variant.barcode ?? product.barcode ?? "",
      ...tail,
      variant.stock,
      product.lowStockAt,
    ]);
  });
  return buildCsv(
    [
      "Produto",
      "Categoria",
      "Cor",
      "Tamanho / variação",
      "Código de barras",
      "Preço de venda",
      "Custo",
      "Estoque",
      "Alerta de estoque baixo em",
    ],
    rows,
  );
}

export function customersCsv(customers: ExportCustomer[], sales: ExportSale[]): string {
  return buildCsv(
    ["Cliente", "Telefone / WhatsApp", "Observações", "Compras", "Total comprado", "A receber"],
    customers.map((customer) => {
      const own = sales.filter((sale) => sale.customerId === customer.id);
      const total = own.reduce((sum, sale) => sum + sale.total, 0);
      const receivable = own.reduce((sum, sale) => sum + saleBalance(sale), 0);
      return [
        customer.name,
        customer.phone ?? "",
        customer.notes ?? "",
        own.length,
        csvMoney(total),
        csvMoney(receivable),
      ];
    }),
  );
}

/** Uma linha por item da venda, com os dados da venda repetidos. */
export function salesCsv(
  sales: ExportSale[],
  products: { id: string; name: string }[],
  customers: ExportCustomer[],
  today = new Date(),
): string {
  const productName = (id: string) =>
    products.find((product) => product.id === id)?.name ?? "Produto removido";
  const customerOf = (sale: ExportSale) =>
    customers.find((customer) => customer.id === sale.customerId);
  const rows = sales.flatMap((sale) => {
    const customer = customerOf(sale);
    return sale.items.map((item) => [
      csvDate(sale.date),
      customer?.name ?? "Sem cliente",
      customer?.phone ?? "",
      paymentMethodLabel(sale.payment),
      RECEIVABLE_STATUS_LABEL[receivableStatus(sale, today)],
      csvDate(sale.dueDate),
      productName(item.productId),
      item.variantLabel ?? "",
      item.quantity,
      csvMoney(item.unitPrice),
      csvMoney(item.total),
      csvMoney(sale.total),
      csvMoney(sale.amountPaid),
      csvMoney(saleBalance(sale)),
    ]);
  });
  return buildCsv(
    [
      "Data da venda",
      "Cliente",
      "Telefone / WhatsApp",
      "Forma de pagamento",
      "Situação",
      "Vencimento a prazo",
      "Produto",
      "Tamanho / variação",
      "Quantidade",
      "Preço unitário",
      "Subtotal do item",
      "Total da venda",
      "Valor pago",
      "Saldo a receber",
    ],
    rows,
  );
}

export function financeCsv(entries: ExportFinanceEntry[]): string {
  return buildCsv(
    ["Data", "Tipo", "Descrição", "Valor", "Origem"],
    entries.map((entry) => [
      csvDate(entry.date),
      entry.type === "income" ? "Entrada" : "Saída",
      entry.description === "Pagamento de fiado" ? "Pagamento a prazo" : entry.description,
      csvMoney(entry.amount),
      entry.saleId ? "Venda" : "Manual",
    ]),
  );
}

export type ExportKind = "produtos" | "clientes" | "vendas" | "financeiro";

/** Nome de arquivo seguro: vitrine-facil-<loja>-<tipo>-<aaaa-mm-dd>.csv */
export function exportFileName(kind: ExportKind, storeName: string, today = new Date()): string {
  const slug = slugify(storeName);
  const day = String(today.getDate()).padStart(2, "0");
  const month = String(today.getMonth() + 1).padStart(2, "0");
  const date = `${today.getFullYear()}-${month}-${day}`;
  const storePart = slug ? `-${slug}` : "";
  return `vitrine-facil${storePart}-${kind}-${date}.csv`;
}
