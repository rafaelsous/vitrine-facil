import { parseInteger, parseMoney } from "./format";
import { sortVariantsBySize } from "./sizeOrder";

export type ProductFormErrors = Partial<
  Record<"name" | "category" | "price" | "cost" | "stock" | "lowStockAt", string>
>;

export type ProductFormValues = {
  name: string;
  finalCategory: string;
  price: string;
  cost: string;
  stock: string;
  lowStockAt: string;
  variantQuantities: Record<string, number>;
};

/** Valida o formulário de produto e converte os campos para números. */
export function validateProductForm(values: ProductFormValues) {
  const parsedPrice = parseMoney(values.price);
  const parsedCost = values.cost.trim() ? parseMoney(values.cost) : 0;
  const selectedVariants = sortVariantsBySize(
    Object.entries(values.variantQuantities)
      .filter(([, quantity]) => quantity > 0)
      .map(([label, quantity]) => ({ id: label, label, stock: quantity })),
  );
  const parsedStock =
    selectedVariants.length > 0
      ? selectedVariants.reduce((sum, variant) => sum + variant.stock, 0)
      : parseInteger(values.stock);
  const errors: ProductFormErrors = {};
  if (!values.name.trim()) errors.name = "Informe o nome do produto.";
  if (!values.finalCategory) errors.category = "Informe a categoria.";
  if (!Number.isFinite(parsedPrice) || parsedPrice <= 0)
    errors.price = "Informe um preço válido, como 49,90.";
  if (!Number.isFinite(parsedCost) || parsedCost < 0)
    errors.cost = "Informe um custo válido ou deixe em branco.";
  if (!Number.isInteger(parsedStock) || parsedStock < 0)
    errors.stock = "Informe a quantidade em estoque ou escolha os tamanhos.";
  const parsedLowStockAt = values.lowStockAt.trim() ? parseInteger(values.lowStockAt) : 3;
  if (!Number.isInteger(parsedLowStockAt) || parsedLowStockAt < 0)
    errors.lowStockAt = "Informe um número inteiro, como 3. Use 0 para não alertar.";
  return { errors, parsedPrice, parsedCost, parsedStock, parsedLowStockAt, selectedVariants };
}
