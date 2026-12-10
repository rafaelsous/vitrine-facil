import { isLowStock, isOutOfStock, matchesStockFilter } from "../lib/stock";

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
