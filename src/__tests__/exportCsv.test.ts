import {
  CSV_BOM,
  buildCsv,
  csvCell,
  csvDate,
  csvMoney,
  csvToUtf8Base64,
  customersCsv,
  exportFileName,
  financeCsv,
  productsCsv,
  salesCsv,
  type ExportSale,
} from "../lib/exportCsv";

describe("csvCell/buildCsv", () => {
  it("texto sempre entre aspas; número, valor e data sem aspas", () => {
    expect(csvCell("simples")).toBe('"simples"');
    expect(csvCell("Vestido Midi Floral")).toBe('"Vestido Midi Floral"');
    expect(csvCell("1.234,56")).toBe("1.234,56");
    expect(csvCell("24/12/2026")).toBe("24/12/2026");
    expect(csvCell("a;b")).toBe('"a;b"');
    expect(csvCell('disse "oi"')).toBe('"disse ""oi"""');
    expect(csvCell("linha1\nlinha2")).toBe('"linha1\nlinha2"');
    expect(csvCell(null)).toBe("");
    expect(csvCell(undefined)).toBe("");
    expect(csvCell(3)).toBe("3");
  });

  it("começa com BOM UTF-8 e separa com ; e CRLF", () => {
    const csv = buildCsv(["Nome", "Preço"], [["Calça", "49,90"]]);
    expect(csv.startsWith(CSV_BOM)).toBe(true);
    expect(csv).toBe(`${CSV_BOM}"Nome";"Preço"\r\n"Calça";49,90\r\n`);
  });

  it("resumo estruturado no topo: rótulo e valor em colunas, largura do cabeçalho", () => {
    const csv = buildCsv(
      ["Nome", "Valor"],
      [["Calça", "49,90"]],
      ["Vitrine Fácil — Produtos da loja Ana Modas", ["Total investido", "R$ 49,90"]],
    );
    expect(csv).toBe(
      `${CSV_BOM}"Vitrine Fácil — Produtos da loja Ana Modas";\r\n` +
        `"Total investido";"R$ 49,90"\r\n;\r\n"Nome";"Valor"\r\n"Calça";49,90\r\n`,
    );
  });

  it("regressão: toda linha tem o mesmo nº de separadores (detecção do Calc)", () => {
    // Print do Rafael no LibreOffice: resumo em célula única, sem
    // ";", fez o Calc separar por espaço — título e nomes quebrados
    // palavra a palavra. Agora resumo, branco, cabeçalho e dados
    // têm todos a mesma largura e texto entre aspas.
    const csv = productsCsv(
      [
        {
          name: "Vestido Midi Floral",
          category: "Roupas",
          price: 149.9,
          cost: 79.9,
          stock: 1,
          lowStockAt: 3,
          variants: [{ label: "P", stock: 1, barcode: "VF000003" }],
        },
      ],
      new Date(2026, 11, 24),
      "Ana Modas",
    );
    const lines = csv.replace(CSV_BOM, "").trimEnd().split("\r\n");
    const separators = lines.map((line) => line.split(";").length);
    expect(new Set(separators).size).toBe(1);
    expect(lines[0]).toBe('"Vitrine Fácil — Produtos da loja Ana Modas";;;;;;;');
    expect(lines).toContain('"Total investido em mercadorias (custo × estoque)";"R$ 79,90";;;;;;');
    expect(lines).toContain('"Vestido Midi Floral";"Roupas";"P";"VF000003";149,90;79,90;1;3');
  });

  it("coluna opcional toda vazia sai; com algum valor, fica", () => {
    const semCor = buildCsv(["Produto", "Cor", "Preço"], [["Vestido", "", "149,90"]], [], ["Cor"]);
    expect(semCor).toBe(`${CSV_BOM}"Produto";"Preço"\r\n"Vestido";149,90\r\n`);
    const comCor = buildCsv(
      ["Produto", "Cor", "Preço"],
      [
        ["Vestido", "Lavanda", "149,90"],
        ["Bolsa", "", "119,90"],
      ],
      [],
      ["Cor"],
    );
    expect(comCor).toContain('"Produto";"Cor";"Preço"');
    expect(comCor).toContain('"Bolsa";;119,90');
  });
});

describe("csvToUtf8Base64 (bytes exatos do arquivo)", () => {
  // Buffer é do Node (ambiente do Jest); sem @types/node no projeto,
  // o acesso vai por globalThis com o tipo mínimo usado aqui.
  const NodeBuffer = (
    globalThis as unknown as {
      Buffer: {
        from: (
          value: string | number[],
          encoding?: string,
        ) => {
          subarray: (start: number, end?: number) => { toString: (enc: string) => string };
          toString: (enc: string) => string;
          includes: (needle: unknown) => boolean;
          [index: number]: number;
        };
      };
    }
  ).Buffer;
  const decode = (base64: string) => NodeBuffer.from(base64, "base64");

  it("começa com os bytes do BOM UTF-8 (EF BB BF)", () => {
    const bytes = decode(csvToUtf8Base64("Nome;Preço\r\nCalça;49,90\r\n"));
    expect([bytes[0], bytes[1], bytes[2]]).toEqual([0xef, 0xbb, 0xbf]);
  });

  it("acentos e cedilha vão em UTF-8, sem duplicar BOM existente", () => {
    const csv = buildCsv(["Produto", "Situação"], [["Calça jeans — coração", "A prazo"]]);
    const bytes = decode(csvToUtf8Base64(csv));
    expect([bytes[0], bytes[1], bytes[2]]).toEqual([0xef, 0xbb, 0xbf]);
    expect(bytes.subarray(3, 6).toString("hex")).not.toBe("efbbbf");
    expect(bytes.toString("utf8")).toBe(csv);
    // ç = C3 A7, ã = C3 A3, — = E2 80 94 em UTF-8.
    expect(bytes.includes(NodeBuffer.from([0xc3, 0xa7]))).toBe(true);
    expect(bytes.includes(NodeBuffer.from([0xc3, 0xa3]))).toBe(true);
    expect(bytes.includes(NodeBuffer.from([0xe2, 0x80, 0x94]))).toBe(true);
  });

  it("emoji (par de substituição) codifica em 4 bytes UTF-8", () => {
    const bytes = decode(csvToUtf8Base64("🛍️"));
    expect(bytes.toString("utf8")).toBe(`${CSV_BOM}🛍️`);
  });
});

describe("csvMoney/csvDate", () => {
  it("valor monetário como número pt-BR, sem R$", () => {
    expect(csvMoney(1234.5)).toBe("1.234,50");
    expect(csvMoney(0)).toBe("0,00");
    expect(csvMoney(49.9)).toBe("49,90");
  });

  it("data dd/mm/aaaa, vencimento sem depender de fuso", () => {
    expect(csvDate("2027-01-29")).toBe("29/01/2027");
    expect(csvDate("2026-12-22T12:00:00")).toBe("22/12/2026");
    expect(csvDate(null)).toBe("");
    expect(csvDate("não é data")).toBe("");
  });
});

const sale: ExportSale = {
  items: [
    { productId: "p1", variantLabel: "M", quantity: 2, unitPrice: 149.9, total: 299.8 },
    { productId: "p2", variantLabel: null, quantity: 1, unitPrice: 119.9, total: 119.9 },
  ],
  total: 419.7,
  payment: "Fiado",
  date: "2026-12-22T12:00:00",
  customerId: "c1",
  dueDate: "2027-01-20",
  amountPaid: 100,
};

describe("CSVs por tipo", () => {
  it("produtos com variações, estoque e código por linha", () => {
    const csv = productsCsv([
      {
        name: "Vestido; Midi",
        category: "Roupas",
        price: 149.9,
        cost: 79.9,
        stock: 15,
        lowStockAt: 3,
        color: "Lavanda",
        barcode: "7891000315507",
        variants: [
          { label: "P", stock: 5, barcode: "VF000010" },
          { label: "M", stock: 10 },
        ],
      },
    ]);
    expect(csv).toContain("Vitrine Fácil — Produtos");
    expect(csv).toContain('"Total investido em mercadorias (custo × estoque)";"R$ 1.198,50"');
    expect(csv).toContain('"Valor potencial de venda (preço × estoque)";"R$ 2.248,50"');
    expect(csv).toContain("Código de barras");
    expect(csv).toContain('"Vestido; Midi";"Roupas";"Lavanda";"P";"VF000010";149,90;79,90;5;3');
    expect(csv).toContain(
      '"Vestido; Midi";"Roupas";"Lavanda";"M";"7891000315507";149,90;79,90;10;3',
    );
  });

  it("clientes com compras, total e a receber", () => {
    const csv = customersCsv(
      [{ id: "c1", name: "Mariana Costa", phone: "11900000001", notes: null }],
      [sale],
    );
    expect(csv).toContain('"Total a receber dos clientes";"R$ 319,70"');
    // Observações toda vazia: coluna opcional sai do arquivo.
    expect(csv).not.toContain("Observações");
    expect(csv).toContain('"Mariana Costa";"11900000001";1;419,70;319,70');
  });

  it("vendas: uma linha por item, com saldo da venda a prazo parcial", () => {
    const csv = salesCsv(
      [sale],
      [
        { id: "p1", name: "Vestido Midi" },
        { id: "p2", name: "Bolsa" },
      ],
      [{ id: "c1", name: "Mariana Costa", phone: "11900000001" }],
      new Date(2026, 11, 23),
    );
    const lines = csv.trim().split("\r\n");
    // Resumo (7 linhas) + linha em branco + cabeçalho + 2 itens.
    expect(lines).toHaveLength(11);
    expect(lines[0]).toContain("Vitrine Fácil — Vendas");
    expect(lines.some((l) => l.startsWith('"Total vendido";"R$ 419,70"'))).toBe(true);
    expect(lines.some((l) => l.startsWith('"Saldo a receber";"R$ 319,70"'))).toBe(true);
    expect(lines[7]).toMatch(/^;+$/);
    expect(lines[9]).toContain(
      '22/12/2026;"Mariana Costa";"11900000001";"A prazo";"Parcial";20/01/2027',
    );
    expect(lines[9]).toContain('"Vestido Midi";"M";2;149,90;299,80;419,70;100,00;319,70');
    expect(lines[10]).toContain('"Bolsa";;1;119,90;119,90');
  });

  it("financeiro com tipo e origem", () => {
    const csv = financeCsv([
      { type: "income", description: "Venda", amount: 419.7, date: "2026-12-22", saleId: "v1" },
      { type: "expense", description: "Frete", amount: 60, date: "2026-12-22", saleId: null },
    ]);
    expect(csv).toContain('"Total de entradas";"R$ 419,70"');
    expect(csv).toContain('"Saldo (entradas − saídas)";"R$ 359,70"');
    expect(csv).toContain('22/12/2026;"Entrada";"Venda";419,70;"Venda"');
    expect(csv).toContain('22/12/2026;"Saída";"Frete";60,00;"Manual"');
  });

  it("nome de arquivo seguro com loja e data", () => {
    expect(exportFileName("vendas", "Ana Modas", new Date(2026, 11, 23))).toBe(
      "vitrine-facil-ana-modas-vendas-2026-12-23.csv",
    );
    expect(exportFileName("produtos", "Loja da Çã", new Date(2026, 0, 5))).toBe(
      "vitrine-facil-loja-da-ca-produtos-2026-01-05.csv",
    );
  });
});
