import {
  barcodeConflict,
  barcodeError,
  buildLabelHtml,
  canDrawCode128,
  code128Modules,
  eanCheckDigitWarning,
  findByBarcode,
  labelFileName,
  nextInternalBarcode,
  nextInternalBarcodes,
  normalizeBarcode,
  type BarcodeProduct,
} from "../lib/barcode";
import { productsCsv } from "../lib/exportCsv";

const products: BarcodeProduct[] = [
  {
    id: "1",
    name: "Vestido Midi",
    stock: 13,
    barcode: "7891000315507",
    variants: [
      { id: "v1", label: "P", stock: 4, barcode: "VF000010" },
      { id: "v2", label: "M", stock: 6, barcode: null },
    ],
  },
  { id: "2", name: "Bolsa <b>Transversal</b>", stock: 2, barcode: "VF000002", variants: [] },
];

describe("código de barras", () => {
  it("normaliza espaços e valida tamanho", () => {
    expect(normalizeBarcode(" 7891 0003 ")).toBe("78910003");
    expect(barcodeError("")).toBeNull();
    expect(barcodeError("123")).toMatch(/pelo menos 4/);
    expect(barcodeError("x".repeat(65))).toMatch(/no máximo 64/);
    expect(barcodeError("7891000315507")).toBeNull();
  });

  it("avisa dígito verificador EAN sem bloquear", () => {
    expect(eanCheckDigitWarning("7891000315507")).toBeNull();
    expect(eanCheckDigitWarning("7891000315508")).toMatch(/dígito verificador/);
    expect(eanCheckDigitWarning("VF000001")).toBeNull();
  });

  it("procura variante antes do produto, sem diferenciar maiúsculas", () => {
    const variant = findByBarcode(products, "vf000010");
    expect(variant?.product.id).toBe("1");
    expect(variant?.variant?.label).toBe("P");
    const product = findByBarcode(products, "7891000315507");
    expect(product?.product.id).toBe("1");
    expect(product?.variant).toBeUndefined();
    expect(findByBarcode(products, "https://exemplo.com")).toBeUndefined();
  });

  it("nomeia o conflito e ignora o próprio registro", () => {
    expect(barcodeConflict(products, "VF000010")).toEqual({
      productName: "Vestido Midi",
      variantLabel: "P",
    });
    expect(
      barcodeConflict(products, "VF000010", { productId: "1", variantLabel: "P" }),
    ).toBeUndefined();
    expect(barcodeConflict(products, "VF000002", { productId: "1" })?.productName).toMatch(/Bolsa/);
  });

  it("gera o próximo código interno pulando os em uso", () => {
    expect(nextInternalBarcode(products)).toBe("VF000011");
    expect(nextInternalBarcode([])).toBe("VF000001");
  });

  it("gera códigos internos em lote sem colidir com salvos nem com o formulário", () => {
    // Salvos: VF000010 (variante) e VF000002 (produto). Formulário
    // aberto já tem VF000011 digitado num tamanho e VF000013 no produto.
    // A sequência continua depois do maior VF conhecido (salvo ou do
    // formulário): 13 já está no formulário, então gera 14, 15 e 16.
    expect(nextInternalBarcodes(products, 3, ["VF000011", "VF000013", ""])).toEqual([
      "VF000014",
      "VF000015",
      "VF000016",
    ]);
    expect(nextInternalBarcodes(products, 0)).toEqual([]);
    expect(nextInternalBarcode(products, ["VF000011"])).toBe("VF000012");
  });

  it("codifica Code128-B com início, verificador e parada", () => {
    const modules = code128Modules("VF000001");
    // Início + 8 símbolos + verificador = 10 símbolos de 11 módulos + parada de 13.
    expect(modules).toHaveLength(10 * 11 + 13);
    expect(modules[0]).toBe(true);
    expect(canDrawCode128("VF000001")).toBe(true);
    expect(canDrawCode128("código-ç")).toBe(false);
    expect(() => code128Modules("código-ç")).toThrow(/etiqueta não desenha/);
  });

  it("monta a folha de etiquetas escapando o nome e repetindo a quantidade", () => {
    const html = buildLabelHtml({
      storeName: "Ana Modas",
      productName: "Bolsa <b>Transversal</b>",
      price: 119.9,
      barcode: "VF000002",
      quantity: 3,
    });
    expect(html).toContain("Bolsa &lt;b&gt;Transversal&lt;/b&gt;");
    expect(html.match(/class="label"/g)).toHaveLength(3);
    expect(html).toContain("VF000002");
    expect(labelFileName("Bolsa Transversal", "VF000002")).toBe(
      "etiqueta-bolsa-transversal-vf000002.pdf",
    );
  });

  it("CSV de produtos ganha código e uma linha por variação", () => {
    const csv = productsCsv(
      products.map((product) => ({
        name: product.name,
        category: "Roupas",
        price: 149.9,
        cost: 79.9,
        stock: product.stock,
        lowStockAt: 3,
        barcode: product.barcode,
        variants: product.variants,
      })),
    );
    expect(csv).toContain("Código de barras");
    expect(csv).toContain('"P";"VF000010"');
    // Variação sem código próprio herda o código do produto na planilha.
    expect(csv).toContain('"M";"7891000315507"');
    expect(csv).toContain("VF000002");
  });
});
