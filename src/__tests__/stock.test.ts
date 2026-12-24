import {
  isLowStock,
  isOutOfStock,
  matchesStockFilter,
  summarizeInventoryValue,
} from "../lib/stock";

describe("estoque", () => {
  it("esgotado é estoque zero", () => {
    expect(isOutOfStock({ stock: 0, lowStockAt: 3 })).toBe(true);
    expect(isOutOfStock({ stock: 1, lowStockAt: 3 })).toBe(false);
  });

  it("estoque baixo respeita o limite do produto", () => {
    expect(isLowStock({ stock: 3, lowStockAt: 3 })).toBe(true);
    expect(isLowStock({ stock: 4, lowStockAt: 3 })).toBe(false);
    expect(isLowStock({ stock: 5, lowStockAt: 5 })).toBe(true);
  });

  it("limite zero desativa o alerta e esgotado não é estoque baixo", () => {
    expect(isLowStock({ stock: 1, lowStockAt: 0 })).toBe(false);
    expect(isLowStock({ stock: 0, lowStockAt: 3 })).toBe(false);
  });

  it("filtro Todos/Estoque baixo/Esgotados", () => {
    const low = { stock: 2, lowStockAt: 3 };
    const out = { stock: 0, lowStockAt: 3 };
    const ok = { stock: 10, lowStockAt: 3 };
    expect(matchesStockFilter(low, "low")).toBe(true);
    expect(matchesStockFilter(out, "low")).toBe(false);
    expect(matchesStockFilter(out, "out")).toBe(true);
    expect(matchesStockFilter(ok, "all")).toBe(true);
    expect(matchesStockFilter(ok, "low")).toBe(false);
  });
});

describe("summarizeInventoryValue", () => {
  it("soma custo × estoque por variação e preço × estoque", () => {
    const summary = summarizeInventoryValue([
      { price: 150, cost: 80, stock: 12, variants: [{ stock: 5 }, { stock: 7 }] },
      { price: 100, cost: 60, stock: 2, variants: [] },
    ]);
    expect(summary).toEqual({
      units: 14,
      invested: 80 * 12 + 60 * 2,
      potentialRevenue: 150 * 12 + 100 * 2,
      productsWithoutCost: 0,
    });
  });

  it("estoque negativo conta zero e sem custo fica fora do investido", () => {
    const summary = summarizeInventoryValue([
      { price: 100, cost: 50, stock: -2, variants: [{ stock: 3 }, { stock: -1 }] },
      { price: 90, cost: 0, stock: 4, variants: [] },
      { price: 90, cost: 0, stock: 0, variants: [] },
    ]);
    expect(summary.units).toBe(7);
    expect(summary.invested).toBe(150);
    expect(summary.potentialRevenue).toBe(300 + 360);
    expect(summary.productsWithoutCost).toBe(1);
  });

  it("loja sem produtos zera tudo", () => {
    expect(summarizeInventoryValue([])).toEqual({
      units: 0,
      invested: 0,
      potentialRevenue: 0,
      productsWithoutCost: 0,
    });
  });
});
