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

export type InventoryValueProduct = {
  price: number;
  cost: number;
  stock: number;
  variants?: { stock: number }[];
};

export type InventoryValue = {
  /** Unidades em estoque (soma das variações; negativo conta zero). */
  units: number;
  /** Custo × estoque: quanto há investido/parado em mercadorias. */
  invested: number;
  /** Preço de venda × estoque: quanto pode voltar se vender tudo. */
  potentialRevenue: number;
  /** Produtos com estoque mas sem custo informado (fora do investido). */
  productsWithoutCost: number;
};

/**
 * Total investido em mercadorias e valor potencial de venda.
 * Com variações, soma variação a variação (o estoque total do
 * produto é essa mesma soma); sem variações, usa o estoque único.
 * Estoque negativo (venda offline aceita na sincronização, sinalizado
 * na tela) conta zero aqui: mercadoria que não existe não é dinheiro
 * parado nem receita potencial, e não deve abater o total dos demais.
 */
export function summarizeInventoryValue(products: InventoryValueProduct[]): InventoryValue {
  const summary: InventoryValue = {
    units: 0,
    invested: 0,
    potentialRevenue: 0,
    productsWithoutCost: 0,
  };
  for (const product of products) {
    const quantities =
      product.variants && product.variants.length > 0
        ? product.variants.map((variant) => variant.stock)
        : [product.stock];
    const units = quantities.reduce((sum, quantity) => sum + Math.max(0, quantity), 0);
    summary.units += units;
    summary.invested += Math.max(0, product.cost) * units;
    summary.potentialRevenue += Math.max(0, product.price) * units;
    if (units > 0 && product.cost <= 0) summary.productsWithoutCost += 1;
  }
  return summary;
}
