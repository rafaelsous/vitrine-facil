/**
 * Exportação dos dados da loja ativa em CSV (lógica pura/testável).
 *
 * Formato pensado para abrir direto no Excel pt-BR, no computador e
 * no celular: separador ";", BOM UTF-8 no início (acentos corretos),
 * linhas CRLF, valores monetários como número pt-BR ("1.234,56",
 * sem "R$", para o Excel somar) e datas dd/mm/aaaa. Fotos não vão
 * no CSV (só os dados cadastrais).
 *
 * Cada arquivo abre com um resumo (título, data e totais) ANTES do
 * cabeçalho: a usuária vê os totais ao abrir, sem linha de total no
 * rodapé contaminando a soma das colunas na planilha. Depois do
 * resumo vai uma linha em branco e então o cabeçalho com os dados.
 *
 * Resumo estruturado, nunca texto solto: cada linha dele tem o
 * mesmo número de células do cabeçalho (rótulo na primeira coluna,
 * valor na segunda, resto vazio) e toda célula de texto vai entre
 * aspas. Linha de resumo em célula única, sem ";", confundia a
 * detecção automática de separador do LibreOffice Calc, que abria
 * o arquivo separando por espaço/vírgula — título e nomes quebrados
 * palavra a palavra em colunas, dados incompreensíveis. Com ";"
 * em todas as linhas e aspas no texto, Excel, Calc e planilha do
 * celular detectam o separador e cada valor cai na sua coluna.
 */
import { slugify } from "./format";
import { summarizeInventoryValue } from "./stock";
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

/**
 * Escapa uma célula. Texto sempre entre aspas (espaço, ";" e aspas
 * dentro do valor nunca viram separador nem quebram a coluna);
 * número e os formatos de valor/data pt-BR vão sem aspas, para a
 * planilha reconhecer como número/data e somar.
 */
export function csvCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined || value === "") return "";
  if (typeof value === "number") return String(value);
  if (/^-?\d{1,3}(\.\d{3})*,\d{2}$/.test(value) || /^\d{2}\/\d{2}\/\d{4}$/.test(value)) {
    return value;
  }
  return `"${value.replace(/"/g, '""')}"`;
}

/** Linha do resumo: texto solto (título/observação) ou rótulo+valor. */
export type CsvSummaryLine = string | [string, string | number];

/**
 * Monta o CSV completo (BOM + resumo + linha em branco + cabeçalho
 * + linhas, CRLF). O resumo é opcional; cada linha dele é
 * preenchida até a largura do cabeçalho (rótulo na primeira
 * coluna, valor na segunda), para toda linha do arquivo ter o
 * mesmo número de separadores — é o que faz a detecção automática
 * do Excel/Calc/celular acertar o ";" (ver topo do arquivo).
 */
export function buildCsv(
  headers: string[],
  rows: (string | number | null | undefined)[][],
  summary: CsvSummaryLine[] = [],
  optionalColumns: string[] = [],
): string {
  // Coluna opcional toda vazia (cor, código, observações...) só
  // ocupa largura na tela do celular: sai do arquivo. Com um valor
  // que seja, fica — e as linhas sem valor mantêm a célula vazia.
  const keptIndexes = headers
    .map((header, index) => ({ header, index }))
    .filter(
      ({ header, index }) =>
        !optionalColumns.includes(header) ||
        rows.some((row) => row[index] !== null && row[index] !== undefined && row[index] !== ""),
    )
    .map(({ index }) => index);
  const keptHeaders = keptIndexes.map((index) => headers[index]);
  const keptRows = rows.map((row) => keptIndexes.map((index) => row[index]));
  const width = keptHeaders.length;
  const padToWidth = (cells: (string | number)[]) =>
    [...cells, ...Array.from({ length: Math.max(0, width - cells.length) }, () => "")]
      .map(csvCell)
      .join(";");
  const summaryLines =
    summary.length > 0
      ? [
          ...summary.map((line) => padToWidth(typeof line === "string" ? [line] : line)),
          padToWidth([]),
        ]
      : [];
  const lines = [
    ...summaryLines,
    ...[keptHeaders, ...keptRows].map((row) => row.map(csvCell).join(";")),
  ];
  return `${CSV_BOM}${lines.join("\r\n")}\r\n`;
}

const BASE64_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

/**
 * Codifica o texto em UTF-8 e devolve em base64, byte a byte.
 *
 * Por que não gravar a string direto: o CSV já nascia com BOM na
 * string e `encoding: UTF8` na gravação, abria certo no PC, mas no
 * celular os acentos quebravam — planilha móvel que não reconhece o
 * BOM (ou gravação nativa que o descarta/normaliza) lê os bytes
 * como ANSI e "Calça" vira caracteres estranhos. Gravando os bytes
 * exatos via base64, o arquivo começa garantido com EF BB BF e todo
 * acento vai em UTF-8, sem depender de como o gravador nativo
 * trata a string. Teste em exportCsv.test.ts confere os bytes.
 */
/** Codifica texto em bytes UTF-8 (sem depender de TextEncoder). */
export function utf8Bytes(text: string): number[] {
  const bytes: number[] = [];
  for (const char of text) {
    const code = char.codePointAt(0) ?? 0;
    if (code < 0x80) {
      bytes.push(code);
    } else if (code < 0x800) {
      bytes.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
    } else if (code < 0x10000) {
      bytes.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
    } else {
      bytes.push(
        0xf0 | (code >> 18),
        0x80 | ((code >> 12) & 0x3f),
        0x80 | ((code >> 6) & 0x3f),
        0x80 | (code & 0x3f),
      );
    }
  }
  return bytes;
}

/** Codifica bytes em base64 para gravação exata via expo-file-system. */
export function bytesToBase64(bytes: number[]): string {
  let base64 = "";
  for (let index = 0; index < bytes.length; index += 3) {
    const [first, second, third] = bytes.slice(index, index + 3);
    base64 += BASE64_ALPHABET[first >> 2];
    base64 += BASE64_ALPHABET[((first & 0x03) << 4) | ((second ?? 0) >> 4)];
    base64 +=
      second === undefined ? "=" : BASE64_ALPHABET[((second & 0x0f) << 2) | ((third ?? 0) >> 6)];
    base64 += third === undefined ? "=" : BASE64_ALPHABET[third & 0x3f];
  }
  return base64;
}

export function csvToUtf8Base64(content: string): string {
  const text = content.startsWith(CSV_BOM) ? content : `${CSV_BOM}${content}`;
  return bytesToBase64(utf8Bytes(text));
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

/** Título (com a loja) + data do resumo que abre cada arquivo. */
function summaryTitle(kindLabel: string, today: Date, storeName?: string): CsvSummaryLine[] {
  const store = storeName?.trim() ? ` da loja ${storeName.trim()}` : "";
  return [`Vitrine Fácil — ${kindLabel}${store}`, ["Exportado em", csvDate(today.toISOString())]];
}

/** Linha de total do resumo, com R$ (é leitura, não coluna somável). */
function summaryMoney(label: string, value: number): CsvSummaryLine {
  return [label, `R$ ${csvMoney(value)}`];
}

/**
 * Uma linha por variação (com o código dela, ou o do produto quando a
 * variação não tem código próprio); produto sem variações, uma linha.
 */
export function productsCsv(
  products: ExportProduct[],
  today = new Date(),
  storeName?: string,
): string {
  const inventory = summarizeInventoryValue(products);
  const summary: CsvSummaryLine[] = [
    ...summaryTitle("Produtos", today, storeName),
    ["Produtos cadastrados", products.length],
    ["Itens em estoque", inventory.units],
    summaryMoney("Total investido em mercadorias (custo × estoque)", inventory.invested),
    summaryMoney("Valor potencial de venda (preço × estoque)", inventory.potentialRevenue),
    ...(inventory.productsWithoutCost > 0
      ? [
          `Observação: ${inventory.productsWithoutCost} ${
            inventory.productsWithoutCost === 1
              ? "produto sem custo informado não entra"
              : "produtos sem custo informado não entram"
          } no total investido.`,
        ]
      : []),
  ];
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
    summary,
    ["Cor", "Tamanho / variação", "Código de barras"],
  );
}

export function customersCsv(
  customers: ExportCustomer[],
  sales: ExportSale[],
  today = new Date(),
  storeName?: string,
): string {
  const rows = customers.map((customer) => {
    const own = sales.filter((sale) => sale.customerId === customer.id);
    const total = own.reduce((sum, sale) => sum + sale.total, 0);
    const receivable = own.reduce((sum, sale) => sum + saleBalance(sale), 0);
    return { customer, purchases: own.length, total, receivable };
  });
  return buildCsv(
    ["Cliente", "Telefone / WhatsApp", "Observações", "Compras", "Total comprado", "A receber"],
    rows.map(({ customer, purchases, total, receivable }) => [
      customer.name,
      customer.phone ?? "",
      customer.notes ?? "",
      purchases,
      csvMoney(total),
      csvMoney(receivable),
    ]),
    [
      ...summaryTitle("Clientes", today, storeName),
      ["Clientes cadastrados", customers.length],
      summaryMoney(
        "Total comprado pelos clientes",
        rows.reduce((sum, row) => sum + row.total, 0),
      ),
      summaryMoney(
        "Total a receber dos clientes",
        rows.reduce((sum, row) => sum + row.receivable, 0),
      ),
    ],
    ["Telefone / WhatsApp", "Observações"],
  );
}

/** Uma linha por item da venda, com os dados da venda repetidos. */
export function salesCsv(
  sales: ExportSale[],
  products: { id: string; name: string }[],
  customers: ExportCustomer[],
  today = new Date(),
  storeName?: string,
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
    [
      ...summaryTitle("Vendas", today, storeName),
      ["Vendas registradas", sales.length],
      [
        "Itens vendidos",
        sales.reduce(
          (sum, sale) => sum + sale.items.reduce((items, item) => items + item.quantity, 0),
          0,
        ),
      ] as [string, number],
      summaryMoney(
        "Total vendido",
        sales.reduce((sum, sale) => sum + sale.total, 0),
      ),
      summaryMoney(
        "Total recebido",
        sales.reduce((sum, sale) => sum + Math.min(sale.amountPaid, sale.total), 0),
      ),
      summaryMoney(
        "Saldo a receber",
        sales.reduce((sum, sale) => sum + saleBalance(sale), 0),
      ),
    ],
    ["Telefone / WhatsApp", "Vencimento a prazo", "Tamanho / variação"],
  );
}

export function financeCsv(
  entries: ExportFinanceEntry[],
  today = new Date(),
  storeName?: string,
): string {
  const income = entries
    .filter((entry) => entry.type === "income")
    .reduce((sum, entry) => sum + entry.amount, 0);
  const expenses = entries
    .filter((entry) => entry.type === "expense")
    .reduce((sum, entry) => sum + entry.amount, 0);
  return buildCsv(
    ["Data", "Tipo", "Descrição", "Valor", "Origem"],
    entries.map((entry) => [
      csvDate(entry.date),
      entry.type === "income" ? "Entrada" : "Saída",
      entry.description === "Pagamento de fiado" ? "Pagamento a prazo" : entry.description,
      csvMoney(entry.amount),
      entry.saleId ? "Venda" : "Manual",
    ]),
    [
      ...summaryTitle("Financeiro", today, storeName),
      ["Lançamentos", entries.length],
      summaryMoney("Total de entradas", income),
      summaryMoney("Total de saídas", expenses),
      summaryMoney("Saldo (entradas − saídas)", income - expenses),
    ],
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

/** Nome do ZIP com vários CSVs: vitrine-facil-<loja>-dados-<aaaa-mm-dd>.zip */
export function exportBundleFileName(storeName: string, today = new Date()): string {
  const slug = slugify(storeName);
  const day = String(today.getDate()).padStart(2, "0");
  const month = String(today.getMonth() + 1).padStart(2, "0");
  const date = `${today.getFullYear()}-${month}-${day}`;
  const storePart = slug ? `-${slug}` : "";
  return `vitrine-facil${storePart}-dados-${date}.zip`;
}
