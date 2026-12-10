import { validateProductForm } from "../lib/productForm";

const base = {
  name: "Blusa canelada",
  finalCategory: "Roupas",
  price: "49,90",
  cost: "20,00",
  stock: "10",
  lowStockAt: "3",
  variantQuantities: {},
};

describe("validateProductForm", () => {
  it("aceita produto válido sem variações", () => {
    const result = validateProductForm(base);
    expect(result.errors).toEqual({});
    expect(result.parsedPrice).toBeCloseTo(49.9);
    expect(result.parsedStock).toBe(10);
    expect(result.parsedLowStockAt).toBe(3);
  });

  it("soma o estoque das variações e ignora quantidades zero", () => {
    const result = validateProductForm({
      ...base,
      stock: "",
      variantQuantities: { P: 2, M: 3, G: 0 },
    });
    expect(result.errors).toEqual({});
    expect(result.parsedStock).toBe(5);
    expect(result.selectedVariants).toEqual([
      { id: "P", label: "P", stock: 2 },
      { id: "M", label: "M", stock: 3 },
    ]);
  });

  it("aponta erros de nome, categoria, preço e estoque", () => {
    const result = validateProductForm({
      ...base,
      name: " ",
      finalCategory: "",
      price: "0,00",
      stock: "-1",
    });
    expect(result.errors.name).toBeDefined();
    expect(result.errors.category).toBeDefined();
    expect(result.errors.price).toBeDefined();
    expect(result.errors.stock).toBeDefined();
  });

  it("limite de estoque baixo: vazio usa 3, zero desativa, negativo é erro", () => {
    expect(validateProductForm({ ...base, lowStockAt: "" }).parsedLowStockAt).toBe(3);
    expect(validateProductForm({ ...base, lowStockAt: "0" }).errors.lowStockAt).toBeUndefined();
    expect(validateProductForm({ ...base, lowStockAt: "-1" }).errors.lowStockAt).toBeDefined();
  });

  it("custo em branco vale zero; custo negativo é erro", () => {
    expect(validateProductForm({ ...base, cost: "" }).parsedCost).toBe(0);
    expect(validateProductForm({ ...base, cost: "-5,00" }).errors.cost).toBeDefined();
  });
});
