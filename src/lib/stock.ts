export type StockFilter = "all" | "low" | "out";

type StockInfo = { stock: number; lowStockAt: number };

export function isOutOfStock(product: StockInfo): boolean {
  return product.stock === 0;
}

/** Estoque baixo: acima de zero e até o limite do produto (0 desativa). */
export function isLowStock(product: StockInfo): boolean {
  return product.stock > 0 && product.lowStockAt > 0 && product.stock <= product.lowStockAt;
}

export function matchesStockFilter(product: StockInfo, filter: StockFilter): boolean {
  if (filter === "out") return isOutOfStock(product);
  if (filter === "low") return isLowStock(product);
  return true;
}
