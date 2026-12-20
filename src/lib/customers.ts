/** Clientes: busca, máscara de telefone/WhatsApp e resumo do histórico. */
import { normalizeSearch } from "./format";

type CustomerSale = {
  customerId?: string | null;
  productId: string;
  quantity: number;
  total: number;
  /** Itens da venda (venda com vários produtos); ausente = item único legado. */
  items?: { productId: string; quantity: number }[];
};

type CustomerProduct = { id: string; category: string };

/**
 * Máscara simples de telefone brasileiro enquanto digita:
 * "11987654321" -> "(11) 98765-4321"; fixo "(11) 3456-7890".
 */
export function formatPhoneInput(value: string): string {
  const digits = value.replace(/\D/g, "").slice(0, 11);
  if (digits.length <= 2) return digits ? `(${digits}` : "";
  const area = digits.slice(0, 2);
  const rest = digits.slice(2);
  if (rest.length <= 4) return `(${area}) ${rest}`;
  if (rest.length <= 8) return `(${area}) ${rest.slice(0, 4)}-${rest.slice(4)}`;
  return `(${area}) ${rest.slice(0, 5)}-${rest.slice(5)}`;
}

export type CustomerStats = {
  purchaseCount: number;
  totalPurchased: number;
  /** Categoria com mais unidades compradas (undefined sem compras). */
  topCategory?: string;
};

/** Resumo do histórico de compras do cliente, das vendas vinculadas. */
export function customerStats(
  sales: CustomerSale[],
  products: CustomerProduct[],
  customerId: string,
): CustomerStats {
  const own = sales.filter((sale) => sale.customerId === customerId);
  const categoryByProduct = new Map(products.map((product) => [product.id, product.category]));
  const unitsByCategory = new Map<string, number>();
  for (const sale of own) {
    const items = sale.items?.length
      ? sale.items
      : [{ productId: sale.productId, quantity: sale.quantity }];
    for (const item of items) {
      const category = categoryByProduct.get(item.productId);
      if (category) {
        unitsByCategory.set(category, (unitsByCategory.get(category) ?? 0) + item.quantity);
      }
    }
  }
  let topCategory: string | undefined;
  let topUnits = 0;
  for (const [category, units] of unitsByCategory) {
    if (units > topUnits) {
      topCategory = category;
      topUnits = units;
    }
  }
  return {
    purchaseCount: own.length,
    totalPurchased: Math.round(own.reduce((sum, sale) => sum + sale.total, 0) * 100) / 100,
    topCategory,
  };
}

type SearchableCustomer = { name: string; phone?: string | null };

/**
 * Busca de clientes por nome (sem acento/caixa) ou pelos dígitos do
 * telefone. Usada na aba Clientes e na seleção de cliente da venda.
 */
export function filterCustomersByQuery<T extends SearchableCustomer>(
  customers: T[],
  query: string,
): T[] {
  const normalizedQuery = normalizeSearch(query);
  const digitsQuery = query.replace(/\D/g, "");
  return customers.filter((customer) => {
    if (!normalizedQuery) return true;
    if (normalizeSearch(customer.name).includes(normalizedQuery)) return true;
    return Boolean(digitsQuery && (customer.phone ?? "").replace(/\D/g, "").includes(digitsQuery));
  });
}
