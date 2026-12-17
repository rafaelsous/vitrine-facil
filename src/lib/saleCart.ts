/**
 * Lógica pura do carrinho de venda (vários produtos numa venda só).
 * Fica fora do formulário para poder ser testada sem renderizar tela:
 * fusão de itens iguais, total e estoque disponível considerando
 * itens repetidos e o estoque devolvido ao editar uma venda.
 */

export type CartItem = {
  productId: string;
  variantId?: string | null;
  variantLabel?: string | null;
  quantity: number;
  unitPrice: number;
};

/** Dois itens são "o mesmo" quando produto e tamanho coincidem. */
export function sameCartItem(a: CartItem, b: CartItem): boolean {
  return a.productId === b.productId && (a.variantId ?? null) === (b.variantId ?? null);
}

function roundMoney(value: number): number {
  return Math.round(value * 100) / 100;
}

/** Total do carrinho: soma quantidade × preço unitário de cada item. */
export function cartTotal(items: CartItem[]): number {
  return roundMoney(items.reduce((sum, item) => sum + item.quantity * item.unitPrice, 0));
}

/** Quantidade total de unidades no carrinho. */
export function cartQuantity(items: CartItem[]): number {
  return items.reduce((sum, item) => sum + item.quantity, 0);
}

/**
 * Adiciona um item ao carrinho fundindo com o item igual já existente
 * (mesmo produto e tamanho), sem passar do estoque disponível informado.
 * O preço unitário do item que já estava no carrinho é preservado
 * (importante ao editar venda antiga: o preço da época não muda).
 */
export function addCartItem(items: CartItem[], newItem: CartItem, maxQuantity: number): CartItem[] {
  const existingIndex = items.findIndex((item) => sameCartItem(item, newItem));
  if (existingIndex < 0) {
    if (maxQuantity < 1) return items;
    return [...items, { ...newItem, quantity: Math.min(newItem.quantity, maxQuantity) }];
  }
  return items.map((item, index) =>
    index === existingIndex
      ? { ...item, quantity: Math.min(item.quantity + newItem.quantity, maxQuantity) }
      : item,
  );
}

/** Troca a quantidade de um item, limitada entre 1 e o estoque disponível. */
export function setCartItemQuantity(
  items: CartItem[],
  index: number,
  quantity: number,
  maxQuantity: number,
): CartItem[] {
  const capped = Math.max(1, Math.min(quantity, Math.max(1, maxQuantity)));
  return items.map((item, itemIndex) =>
    itemIndex === index ? { ...item, quantity: capped } : item,
  );
}

/**
 * Troca o tamanho de um item. Se já houver outro item do mesmo produto
 * com o tamanho novo, os dois se fundem num item só (quantidades somadas,
 * limitadas ao estoque do tamanho novo).
 */
export function changeCartItemVariant(
  items: CartItem[],
  index: number,
  variantId: string,
  variantLabel: string,
  maxQuantity: number,
): CartItem[] {
  const current = items[index];
  if (!current || current.variantId === variantId) return items;
  const moved: CartItem = { ...current, variantId, variantLabel };
  const targetIndex = items.findIndex(
    (item, itemIndex) => itemIndex !== index && sameCartItem(item, moved),
  );
  if (targetIndex < 0) {
    return items.map((item, itemIndex) =>
      itemIndex === index
        ? { ...moved, quantity: Math.min(moved.quantity, Math.max(1, maxQuantity)) }
        : item,
    );
  }
  return items
    .map((item, itemIndex) =>
      itemIndex === targetIndex
        ? { ...item, quantity: Math.min(item.quantity + current.quantity, maxQuantity) }
        : item,
    )
    .filter((_, itemIndex) => itemIndex !== index);
}

/**
 * Estoque máximo que um item do carrinho pode ter: estoque atual do
 * produto/tamanho, mais o que a venda em edição devolve, menos o que
 * os OUTROS itens do carrinho já reservaram do mesmo produto/tamanho.
 */
export function cartItemMaxQuantity(params: {
  /** Estoque atual (do tamanho, se houver; senão do produto). */
  baseStock: number;
  /** Unidades que a venda original devolve ao editar (0 em venda nova). */
  restoredStock: number;
  items: CartItem[];
  /** Índice do item avaliado; os demais iguais contam como reserva. */
  index: number;
}): number {
  const current = params.items[params.index];
  if (!current) return 0;
  const reservedByOthers = params.items.reduce(
    (sum, item, itemIndex) =>
      itemIndex !== params.index && sameCartItem(item, current) ? sum + item.quantity : sum,
    0,
  );
  return Math.max(0, params.baseStock + params.restoredStock - reservedByOthers);
}

/**
 * Quantas unidades de um produto/tamanho ainda podem entrar no carrinho
 * (estoque + devolvido da edição − já reservado no carrinho).
 */
export function cartAvailableToAdd(params: {
  baseStock: number;
  restoredStock: number;
  items: CartItem[];
  productId: string;
  variantId?: string | null;
}): number {
  const probe: CartItem = {
    productId: params.productId,
    variantId: params.variantId ?? null,
    quantity: 0,
    unitPrice: 0,
  };
  const reserved = params.items.reduce(
    (sum, item) => (sameCartItem(item, probe) ? sum + item.quantity : sum),
    0,
  );
  return Math.max(0, params.baseStock + params.restoredStock - reserved);
}

/** Resumo dos itens de uma venda: "Camiseta", "Camiseta +1 item", "+2 itens". */
export function saleItemsSummary(firstItemName: string, itemCount: number): string {
  const extra = itemCount - 1;
  if (extra <= 0) return firstItemName;
  return `${firstItemName} +${extra} ${extra === 1 ? "item" : "itens"}`;
}
