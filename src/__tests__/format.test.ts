import {
  formatEmailInput,
  formatIntegerInput,
  formatMoneyInput,
  money,
  moneyInputValue,
  normalizeSearch,
  parseInteger,
  parseMoney,
} from "../lib/format";

describe("parseMoney", () => {
  it("interpreta valores em pt-BR", () => {
    expect(parseMoney("1.234,56")).toBeCloseTo(1234.56);
    expect(parseMoney("49,90")).toBeCloseTo(49.9);
    expect(parseMoney("R$ 25,00")).toBe(25);
  });

  it("aceita ponto decimal", () => {
    expect(parseMoney("49.90")).toBeCloseTo(49.9);
  });

  it("retorna NaN para texto inválido", () => {
    expect(parseMoney("")).toBeNaN();
    expect(parseMoney("abc")).toBeNaN();
    expect(parseMoney("1,2,3")).toBeNaN();
  });
});

describe("formatMoneyInput (máscara ao digitar)", () => {
  it("transforma dígitos em centavos formatados", () => {
    expect(formatMoneyInput("4990")).toBe("49,90");
    expect(formatMoneyInput("123456")).toBe("1.234,56");
    expect(formatMoneyInput("5")).toBe("0,05");
    expect(formatMoneyInput("")).toBe("");
    expect(formatMoneyInput("abc")).toBe("");
  });

  it("ignora formatação já presente", () => {
    expect(formatMoneyInput("1.234,56")).toBe("1.234,56");
  });
});

describe("moneyInputValue", () => {
  it("formata número conhecido para o campo", () => {
    expect(moneyInputValue(49.9)).toBe("49,90");
    expect(moneyInputValue(1234.56)).toBe("1.234,56");
    expect(moneyInputValue(0)).toBe("");
  });
});

describe("money", () => {
  it("formata em reais", () => {
    expect(money(49.9)).toContain("49,90");
  });
});

describe("parseInteger", () => {
  it("aceita inteiros e rejeita decimais/texto", () => {
    expect(parseInteger("10")).toBe(10);
    expect(parseInteger("-2")).toBe(-2);
    expect(parseInteger("1,5")).toBeNaN();
    expect(parseInteger("")).toBeNaN();
  });
});

describe("normalizeSearch", () => {
  it("remove acentos e normaliza caixa", () => {
    expect(normalizeSearch("Calça Jeans")).toBe("calca jeans");
    expect(normalizeSearch("  BOLSAS ")).toBe("bolsas");
  });
});

describe("formatIntegerInput (quantidade ao digitar)", () => {
  it("mantém só dígitos, sem zeros à esquerda", () => {
    expect(formatIntegerInput("007")).toBe("7");
    expect(formatIntegerInput("0")).toBe("0");
    expect(formatIntegerInput("1a2")).toBe("12");
    expect(formatIntegerInput("")).toBe("");
  });
});

describe("formatEmailInput (e-mail ao digitar)", () => {
  it("remove espaços e baixa a caixa", () => {
    expect(formatEmailInput(" Maria @Exemplo.com ")).toBe("maria@exemplo.com");
  });
});
