import {
  addCartItem,
  cartAvailableToAdd,
  cartItemMaxQuantity,
  cartQuantity,
  cartTotal,
  changeCartItemVariant,
  saleItemsSummary,
  setCartItemQuantity,
  type CartItem,
} from "../lib/saleCart";

const item = (overrides: Partial<CartItem> = {}): CartItem => ({
  productId: "p1",
  variantId: "v-m",
  variantLabel: "M",
  quantity: 1,
  unitPrice: 50,
  ...overrides,
});

describe("carrinho de venda", () => {
  it("soma total e quantidade de vários produtos", () => {
    const items = [
      item({ quantity: 2, unitPrice: 50 }),
      item({ productId: "p2", variantId: null, variantLabel: null, quantity: 3, unitPrice: 10.5 }),
    ];
    expect(cartTotal(items)).toBe(131.5);
    expect(cartQuantity(items)).toBe(5);
    expect(cartTotal([])).toBe(0);
  });

  it("funde itens iguais ao adicionar, preservando o preço original", () => {
    const items = addCartItem([item({ quantity: 1, unitPrice: 40 })], item({ quantity: 2 }), 10);
    expect(items).toHaveLength(1);
    expect(items[0].quantity).toBe(3);
    expect(items[0].unitPrice).toBe(40);
  });

  it("não funde tamanhos diferentes do mesmo produto", () => {
    const items = addCartItem([item()], item({ variantId: "v-g", variantLabel: "G" }), 10);
    expect(items).toHaveLength(2);
  });

  it("respeita o estoque ao adicionar além do disponível", () => {
    expect(addCartItem([item({ quantity: 2 })], item({ quantity: 5 }), 3)[0].quantity).toBe(3);
    expect(addCartItem([], item(), 0)).toHaveLength(0);
  });

  it("trocar o tamanho funde com item igual já existente", () => {
    const items = changeCartItemVariant(
      [item({ quantity: 2 }), item({ variantId: "v-g", variantLabel: "G", quantity: 1 })],
      0,
      "v-g",
      "G",
      10,
    );
    expect(items).toHaveLength(1);
    expect(items[0].variantId).toBe("v-g");
    expect(items[0].quantity).toBe(3);
  });

  it("trocar o tamanho sem item igual só muda o tamanho e limita ao estoque", () => {
    const items = changeCartItemVariant([item({ quantity: 5 })], 0, "v-g", "G", 2);
    expect(items).toHaveLength(1);
    expect(items[0].variantLabel).toBe("G");
    expect(items[0].quantity).toBe(2);
  });

  it("quantidade fica entre 1 e o estoque disponível", () => {
    expect(setCartItemQuantity([item()], 0, 99, 4)[0].quantity).toBe(4);
    expect(setCartItemQuantity([item()], 0, 0, 4)[0].quantity).toBe(1);
  });

  it("estoque do item considera repetidos e o devolvido da edição", () => {
    const items = [item({ quantity: 2 }), item({ quantity: 3 })];
    // Estoque 4 + 5 devolvidos da venda original − 3 do outro item = 6.
    expect(cartItemMaxQuantity({ baseStock: 4, restoredStock: 5, items, index: 0 })).toBe(6);
    expect(
      cartAvailableToAdd({
        baseStock: 4,
        restoredStock: 5,
        items,
        productId: "p1",
        variantId: "v-m",
      }),
    ).toBe(4);
    // Outro tamanho não consome o estoque deste.
    expect(
      cartAvailableToAdd({
        baseStock: 4,
        restoredStock: 0,
        items,
        productId: "p1",
        variantId: "v-g",
      }),
    ).toBe(4);
  });
});

describe("saleItemsSummary", () => {
  it("um item mostra só o nome", () => {
    expect(saleItemsSummary("Camiseta", 1)).toBe("Camiseta");
    expect(saleItemsSummary("Camiseta", 0)).toBe("Camiseta");
  });

  it("itens extras aparecem no resumo, singular e plural", () => {
    expect(saleItemsSummary("Camiseta", 2)).toBe("Camiseta +1 item");
    expect(saleItemsSummary("Camiseta", 4)).toBe("Camiseta +3 itens");
  });
});
