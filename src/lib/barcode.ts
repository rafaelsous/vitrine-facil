/**
 * Código de barras (Fase 3a — lógica pura/testável).
 *
 * Código opcional no produto e na variante. Na leitura, a variante
 * ganha do produto (código de fábrica de roupa identifica o tamanho).
 * QR lido é só texto: nunca abre URL nem executa nada, só procura um
 * produto com aquele código. O catálogo público não expõe código.
 */
import { escapeHtml } from "./receipt";
import { money, slugify } from "./format";

export type BarcodeVariant = { id: string; label: string; stock: number; barcode?: string | null };
export type BarcodeProduct = {
  id: string;
  name: string;
  stock: number;
  barcode?: string | null;
  variants: BarcodeVariant[];
};

/** Remove espaços (leitor e digitação colam espaço) e apara as pontas. */
export function normalizeBarcode(value: string | null | undefined): string {
  return (value ?? "").replace(/\s+/g, "");
}

/** Comparação sem diferenciar maiúsculas: "vf000001" acha "VF000001". */
function sameBarcode(a: string | null | undefined, b: string): boolean {
  const left = normalizeBarcode(a);
  return left.length > 0 && left.toLowerCase() === b.toLowerCase();
}

/** Erro em português, ou null quando o código pode ser salvo. Vazio é válido (opcional). */
export function barcodeError(value: string | null | undefined): string | null {
  const code = normalizeBarcode(value);
  if (!code) return null;
  if (code.length < 4) return "O código de barras precisa ter pelo menos 4 caracteres.";
  if (code.length > 64) return "O código de barras pode ter no máximo 64 caracteres.";
  return null;
}

/**
 * Dígito verificador EAN-13/EAN-8: só aviso, nunca bloqueio (código
 * interno e Code128 não têm dígito verificador EAN).
 */
export function eanCheckDigitWarning(value: string | null | undefined): string | null {
  const code = normalizeBarcode(value);
  if (!/^\d{8}$|^\d{13}$/.test(code)) return null;
  const digits = code.split("").map(Number);
  const check = digits.pop() as number;
  const sum = digits.reduce((total, digit, index) => {
    // Da direita para a esquerda, pesos alternam 3, 1, 3, 1...
    const fromRight = digits.length - index;
    return total + digit * (fromRight % 2 === 1 ? 3 : 1);
  }, 0);
  const expected = (10 - (sum % 10)) % 10;
  return expected === check
    ? null
    : "Confira o código: o dígito verificador não bate para EAN. Se for código interno, pode salvar assim mesmo.";
}

export type BarcodeMatch<P extends BarcodeProduct = BarcodeProduct> = {
  product: P;
  variant?: BarcodeVariant;
};

/** Procura o código: variante primeiro, depois produto. */
export function findByBarcode<P extends BarcodeProduct>(
  products: P[],
  rawCode: string,
): BarcodeMatch<P> | undefined {
  const code = normalizeBarcode(rawCode);
  if (!code) return undefined;
  for (const product of products) {
    const variant = product.variants.find((candidate) => sameBarcode(candidate.barcode, code));
    if (variant) return { product, variant };
  }
  const product = products.find((candidate) => sameBarcode(candidate.barcode, code));
  return product ? { product } : undefined;
}

export type BarcodeConflict = { productName: string; variantLabel?: string };

/**
 * Quem já usa este código na loja (produto ou variante), ignorando o
 * próprio registro em edição. A mensagem nomeia o conflitante sem
 * revelar nada de outra loja (a lista já é só da loja ativa).
 */
export function barcodeConflict(
  products: BarcodeProduct[],
  rawCode: string,
  exclude?: { productId?: string; variantLabel?: string },
): BarcodeConflict | undefined {
  const code = normalizeBarcode(rawCode);
  if (!code) return undefined;
  for (const product of products) {
    if (sameBarcode(product.barcode, code) && product.id !== exclude?.productId) {
      return { productName: product.name };
    }
    for (const variant of product.variants) {
      const isSelf = product.id === exclude?.productId && variant.label === exclude?.variantLabel;
      if (sameBarcode(variant.barcode, code) && !isSelf) {
        return { productName: product.name, variantLabel: variant.label };
      }
    }
  }
  return undefined;
}

export function barcodeConflictMessage(code: string, conflict: BarcodeConflict): string {
  const where = conflict.variantLabel
    ? `"${conflict.productName}" (tamanho ${conflict.variantLabel})`
    : `"${conflict.productName}"`;
  return `O código ${normalizeBarcode(code)} já está em uso em ${where}. Confira a etiqueta ou use outro código.`;
}

/**
 * Próximos códigos internos da loja: VF + sequência de 6 dígitos,
 * pulando os em uso. `extraCodes` são os códigos ainda não salvos do
 * formulário aberto (produto e tamanhos): gerar para vários tamanhos
 * de uma vez — ou para o produto com código de tamanho já digitado —
 * nunca colide com eles nem entre si.
 */
export function nextInternalBarcodes(
  products: BarcodeProduct[],
  count: number,
  extraCodes: (string | null | undefined)[] = [],
): string[] {
  const used = new Set<string>();
  let highest = 0;
  const collect = (value: string | null | undefined) => {
    const code = normalizeBarcode(value);
    if (!code) return;
    used.add(code.toLowerCase());
    const match = /^VF(\d+)$/i.exec(code);
    if (match) highest = Math.max(highest, Number(match[1]));
  };
  products.forEach((product) => {
    collect(product.barcode);
    product.variants.forEach((variant) => collect(variant.barcode));
  });
  extraCodes.forEach(collect);
  const codes: string[] = [];
  let next = highest + 1;
  while (codes.length < count) {
    const candidate = `VF${String(next).padStart(6, "0")}`;
    next += 1;
    if (used.has(candidate.toLowerCase())) continue;
    used.add(candidate.toLowerCase());
    codes.push(candidate);
  }
  return codes;
}

/** Próximo código interno da loja (um só). */
export function nextInternalBarcode(
  products: BarcodeProduct[],
  extraCodes: (string | null | undefined)[] = [],
): string {
  return nextInternalBarcodes(products, 1, extraCodes)[0];
}

/** Busca textual também encontra pelo código (parcial ou completo). */
export function barcodeSearchText(product: BarcodeProduct): string {
  return [product.barcode ?? "", ...product.variants.map((variant) => variant.barcode ?? "")]
    .join(" ")
    .trim();
}

/* ------------------------------------------------------------------ */
/* Code128 (subconjunto B) para a etiqueta própria                     */
/* ------------------------------------------------------------------ */

/** Larguras barra/espaço de cada símbolo Code128 (0–106). */
const CODE128_PATTERNS = [
  "212222",
  "222122",
  "222221",
  "121223",
  "121322",
  "131222",
  "122213",
  "122312",
  "132212",
  "221213",
  "221312",
  "231212",
  "112232",
  "122132",
  "122231",
  "113222",
  "123122",
  "123221",
  "223211",
  "221132",
  "221231",
  "213212",
  "223112",
  "312131",
  "311222",
  "321122",
  "321221",
  "312212",
  "322112",
  "322211",
  "212123",
  "212321",
  "232121",
  "111323",
  "131123",
  "131321",
  "112313",
  "132113",
  "132311",
  "211313",
  "231113",
  "231311",
  "112133",
  "112331",
  "132131",
  "113123",
  "113321",
  "133121",
  "313121",
  "211331",
  "231131",
  "213113",
  "213311",
  "213131",
  "311123",
  "311321",
  "331121",
  "312113",
  "312311",
  "332111",
  "314111",
  "221411",
  "431111",
  "111224",
  "111422",
  "121124",
  "121421",
  "141122",
  "141221",
  "112214",
  "112412",
  "122114",
  "122411",
  "142112",
  "142211",
  "241211",
  "221114",
  "413111",
  "241112",
  "134111",
  "111242",
  "121142",
  "121241",
  "114212",
  "124112",
  "124211",
  "411212",
  "421112",
  "421211",
  "212141",
  "214121",
  "412121",
  "111143",
  "111341",
  "131141",
  "114113",
  "114311",
  "411113",
  "411311",
  "113141",
  "114131",
  "311141",
  "411131",
  "211412",
  "211214",
  "211232",
  "2331112",
];

const CODE128_START_B = 104;
const CODE128_STOP = 106;

/** A etiqueta só desenha ASCII imprimível (código interno e EAN entram). */
export function canDrawCode128(value: string): boolean {
  const code = normalizeBarcode(value);
  return (
    code.length > 0 &&
    [...code].every((char) => {
      const ascii = char.charCodeAt(0);
      return ascii >= 32 && ascii <= 126;
    })
  );
}

/**
 * Módulos do Code128-B: true = barra, false = espaço, já com início,
 * dígito verificador (módulo 103) e parada. Lança para texto fora do
 * ASCII imprimível — quem chama mostra o motivo em português.
 */
export function code128Modules(value: string): boolean[] {
  const code = normalizeBarcode(value);
  if (!canDrawCode128(code)) {
    throw new Error("Este código tem caracteres que a etiqueta não desenha.");
  }
  const symbols = [...code].map((char) => char.charCodeAt(0) - 32);
  const checksum =
    (CODE128_START_B + symbols.reduce((total, symbol, index) => total + symbol * (index + 1), 0)) %
    103;
  const modules: boolean[] = [];
  for (const symbol of [CODE128_START_B, ...symbols, checksum, CODE128_STOP]) {
    CODE128_PATTERNS[symbol].split("").forEach((width, index) => {
      const bar = index % 2 === 0;
      for (let count = 0; count < Number(width); count += 1) modules.push(bar);
    });
  }
  return modules;
}

/** SVG das barras (largas, para impressora comum não borrar a leitura). */
export function code128Svg(value: string, height = 64): string {
  const modules = code128Modules(value);
  const quiet = 10;
  const width = modules.length + quiet * 2;
  const rects: string[] = [];
  let runStart: number | null = null;
  modules.forEach((bar, index) => {
    if (bar && runStart === null) runStart = index;
    if (!bar && runStart !== null) {
      rects.push(
        `<rect x="${runStart + quiet}" y="0" width="${index - runStart}" height="${height}" />`,
      );
      runStart = null;
    }
  });
  if (runStart !== null) {
    rects.push(
      `<rect x="${runStart + quiet}" y="0" width="${modules.length - runStart}" height="${height}" />`,
    );
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" preserveAspectRatio="none" role="img" aria-label="Código de barras ${escapeHtml(normalizeBarcode(value))}"><rect x="0" y="0" width="${width}" height="${height}" fill="#ffffff" /><g fill="#000000">${rects.join("")}</g></svg>`;
}

export type LabelData = {
  storeName: string;
  productName: string;
  variantLabel?: string | null;
  price: number;
  barcode: string;
  quantity: number;
};

/**
 * Folha A4 de etiquetas adesivas comuns (grade 3 colunas): nome,
 * tamanho, preço, barras Code128 largas e o código escrito embaixo —
 * se a impressão borrar, a lojista digita o número.
 */
export function buildLabelHtml(data: LabelData): string {
  const code = normalizeBarcode(data.barcode);
  const quantity = Math.max(1, Math.min(96, Math.floor(data.quantity) || 1));
  const title = data.variantLabel
    ? `${data.productName} · Tam. ${data.variantLabel}`
    : data.productName;
  const label = `<div class="label">
      <p class="store">${escapeHtml(data.storeName)}</p>
      <p class="name">${escapeHtml(title)}</p>
      <p class="price">${escapeHtml(money(data.price))}</p>
      <div class="bars">${code128Svg(code)}</div>
      <p class="code">${escapeHtml(code)}</p>
    </div>`;
  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="utf-8" />
<style>
  body { font-family: sans-serif; color: #111827; margin: 24px; }
  .sheet { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; }
  .label { border: 1px dashed #cbd5e1; border-radius: 8px; padding: 10px 12px; text-align: center; page-break-inside: avoid; }
  .store { margin: 0; font-size: 10px; color: #5b21b6; font-weight: 700; text-transform: uppercase; }
  .name { margin: 4px 0 2px; font-size: 13px; font-weight: 600; }
  .price { margin: 0 0 6px; font-size: 16px; font-weight: 700; }
  .bars svg { width: 100%; height: 56px; display: block; }
  .code { margin: 4px 0 0; font-size: 12px; letter-spacing: 2px; }
</style>
</head>
<body>
  <div class="sheet">${label.repeat(quantity)}</div>
</body>
</html>`;
}

/** Nome do arquivo da etiqueta: etiqueta-<produto>-<codigo>.pdf */
export function labelFileName(productName: string, barcode: string): string {
  const slug = slugify(productName);
  const code = slugify(normalizeBarcode(barcode)) || "codigo";
  const productPart = slug ? `-${slug}` : "";
  return `etiqueta${productPart}-${code}.pdf`;
}
