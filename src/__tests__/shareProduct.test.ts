import { buildProductShareMessage, isShareCancelled } from "../lib/shareProduct";

describe("buildProductShareMessage", () => {
  it("monta saudação, nome em negrito, preço e frase final", () => {
    const message = buildProductShareMessage({ name: "Vestido midi", price: 129.9, variants: [] });
    expect(message).toContain("Olá! Separei este produto para você:");
    expect(message).toContain("*Vestido midi*");
    expect(message).toContain("129,90");
    expect(message).toContain("Qualquer dúvida, é só chamar!");
    expect(message).not.toContain("Tamanhos");
  });

  it("lista só tamanhos com estoque", () => {
    const message = buildProductShareMessage({
      name: "Blusa",
      price: 49.9,
      variants: [
        { label: "P", stock: 2 },
        { label: "M", stock: 0 },
        { label: "G", stock: 1 },
      ],
    });
    expect(message).toContain("Tamanhos disponíveis: P, G");
  });

  it("omite tamanhos quando todos estão sem estoque", () => {
    const message = buildProductShareMessage({
      name: "Blusa",
      price: 49.9,
      variants: [{ label: "M", stock: 0 }],
    });
    expect(message).not.toContain("Tamanhos");
  });
});

describe("isShareCancelled", () => {
  it("reconhece cancelamento e não confunde com erro real", () => {
    expect(isShareCancelled(new Error("User did not share"))).toBe(false);
    expect(isShareCancelled(new Error("Share cancelled"))).toBe(true);
    expect(isShareCancelled({ message: "canceled" })).toBe(true);
    expect(isShareCancelled(new Error("WhatsApp not installed"))).toBe(false);
  });
});
