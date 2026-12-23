import {
  buildCatalogWhatsAppMessage,
  catalogLink,
  catalogLogoPath,
  catalogProductPhotoPath,
  catalogProductPrefix,
  catalogStockLabel,
  catalogStorePrefix,
  catalogVariants,
  catalogWhatsAppLink,
  formatCatalogPhone,
  formatCatalogPhoneInput,
  formatCatalogSlugInput,
  isProductInCatalog,
  isValidCatalogSlug,
  normalizeCatalogPhone,
  normalizeCatalogSlug,
  normalizeCatalogStockDisplay,
  suggestCatalogSlug,
  validateCatalogPhone,
  validateCatalogSlug,
} from "../lib/catalog";

describe("slug do catálogo", () => {
  it("normaliza acento, caixa, espaço e pontuação", () => {
    expect(normalizeCatalogSlug("Ana Modas")).toBe("ana-modas");
    expect(normalizeCatalogSlug("  Calçados & Cia! ")).toBe("calcados-cia");
    expect(normalizeCatalogSlug("loja__do--centro")).toBe("loja-do-centro");
  });

  it("corta em 30 caracteres sem deixar hífen no fim", () => {
    const slug = normalizeCatalogSlug("uma loja com nome bem comprido mesmo");
    expect(slug.length).toBeLessThanOrEqual(30);
    expect(slug.endsWith("-")).toBe(false);
    expect(isValidCatalogSlug(slug)).toBe(true);
  });

  it("sugere a partir do nome da loja, com sufixo se curto demais", () => {
    expect(suggestCatalogSlug("Ana Modas")).toBe("ana-modas");
    expect(suggestCatalogSlug("Lo")).toBe("lo-loja");
    expect(suggestCatalogSlug("!!!")).toBe("");
    expect(suggestCatalogSlug("")).toBe("");
  });

  it("valida o formato do banco e explica o erro em português", () => {
    expect(validateCatalogSlug("ana-modas")).toBeNull();
    expect(validateCatalogSlug("loja123")).toBeNull();
    expect(validateCatalogSlug("")).toMatch(/apelido/);
    expect(validateCatalogSlug("ab")).toMatch(/pelo menos 3/);
    expect(validateCatalogSlug("a".repeat(31))).toMatch(/no máximo 30/);
    expect(validateCatalogSlug("Ana Modas")).toMatch(/minúsculas/);
    expect(validateCatalogSlug("-ana")).toMatch(/minúsculas/);
    expect(validateCatalogSlug("ana-")).toMatch(/minúsculas/);
    expect(validateCatalogSlug("ana--modas")).toMatch(/minúsculas/);
    expect(validateCatalogSlug("ana_moda")).toMatch(/minúsculas/);
    expect(isValidCatalogSlug("ana-modas")).toBe(true);
    expect(isValidCatalogSlug("Ana")).toBe(false);
  });

  it("monta o link público", () => {
    expect(catalogLink("ana-modas")).toBe(
      "https://rafaelsous.github.io/vitrine-facil/loja.html?loja=ana-modas",
    );
  });
});

describe("telefone público do WhatsApp", () => {
  it("normaliza formatado, com e sem DDI, para só dígitos com DDI", () => {
    expect(normalizeCatalogPhone("(11) 98765-4321")).toBe("5511987654321");
    expect(normalizeCatalogPhone("+55 11 98765-4321")).toBe("5511987654321");
    expect(normalizeCatalogPhone("005511987654321")).toBe("5511987654321");
    expect(normalizeCatalogPhone("11 3456-7890")).toBe("551134567890");
    expect(normalizeCatalogPhone("5511987654321")).toBe("5511987654321");
    expect(normalizeCatalogPhone("+351 912 345 678")).toBe("351912345678");
  });

  it("vazio é válido (catálogo só vitrine) e vira null", () => {
    expect(normalizeCatalogPhone("")).toBeNull();
    expect(normalizeCatalogPhone("   ")).toBeNull();
    expect(validateCatalogPhone("")).toBeNull();
  });

  it("número que não fecha é inválido, com erro em português", () => {
    expect(normalizeCatalogPhone("98765-4321")).toBeUndefined();
    expect(normalizeCatalogPhone("(11) 88765-4321")).toBeUndefined();
    expect(normalizeCatalogPhone("123")).toBeUndefined();
    expect(validateCatalogPhone("123")).toMatch(/Confira o telefone/);
    expect(validateCatalogPhone("(11) 98765-4321")).toBeNull();
  });

  it("exibe os dígitos salvos formatados para o campo", () => {
    expect(formatCatalogPhone("5511987654321")).toBe("(11) 98765-4321");
    expect(formatCatalogPhone("551134567890")).toBe("(11) 3456-7890");
    expect(formatCatalogPhone(null)).toBe("");
    expect(formatCatalogPhone(undefined)).toBe("");
  });
});

describe("mensagem de pedido pelo WhatsApp", () => {
  it("com tamanho escolhido, o tamanho vai na mensagem", () => {
    expect(
      buildCatalogWhatsAppMessage({ name: "Vestido Midi Floral", price: 149.9, size: "M" }).replace(
        /\u00a0/g,
        " ",
      ),
    ).toBe("Oi! Vi o *Vestido Midi Floral* (tam. M) por R$ 149,90 no catálogo e quero saber mais.");
  });

  it("sem tamanho, pergunta quais há", () => {
    expect(
      buildCatalogWhatsAppMessage({ name: "Bolsa Transversal", price: 89.9 }).replace(
        /\u00a0/g,
        " ",
      ),
    ).toBe("Oi! Vi o *Bolsa Transversal* por R$ 89,90 no catálogo. Quais tamanhos você tem?");
  });

  it("monta o link wa.me com a mensagem codificada", () => {
    const link = catalogWhatsAppLink("5511987654321", "Oi! Vi o *Vestido*");
    expect(link).toBe("https://wa.me/5511987654321?text=Oi!%20Vi%20o%20*Vestido*");
  });
});

describe("visibilidade e estoque exibido", () => {
  it("oculto ou esgotado fica fora; visível com estoque entra", () => {
    expect(isProductInCatalog({ visibleInCatalog: true, stock: 3, lowStockAt: 1 })).toBe(true);
    expect(isProductInCatalog({ visibleInCatalog: false, stock: 3, lowStockAt: 1 })).toBe(false);
    expect(isProductInCatalog({ visibleInCatalog: true, stock: 0, lowStockAt: 1 })).toBe(false);
    // Cache antigo sem o campo: padrão do banco é visível.
    expect(isProductInCatalog({ stock: 2, lowStockAt: 1 })).toBe(true);
  });

  it("tamanho esgotado some dos chips, os demais ficam", () => {
    const variants = [
      { label: "P", stock: 0 },
      { label: "M", stock: 2 },
      { label: "G", stock: 1 },
    ];
    expect(catalogVariants(variants).map((variant) => variant.label)).toEqual(["M", "G"]);
  });

  it("modo none nunca mostra; exact mostra a quantidade", () => {
    expect(catalogStockLabel({ stock: 2, lowStockAt: 3 }, "none")).toBeNull();
    expect(catalogStockLabel({ stock: 2, lowStockAt: 3 }, "exact")).toBe("2 un.");
    expect(catalogStockLabel({ stock: 1, lowStockAt: 3 }, "exact")).toBe("1 un.");
  });

  it("modo low mostra 'Últimas peças' só no limite de estoque baixo", () => {
    expect(catalogStockLabel({ stock: 3, lowStockAt: 3 }, "low")).toBe("Últimas peças");
    expect(catalogStockLabel({ stock: 1, lowStockAt: 3 }, "low")).toBe("Últimas peças");
    expect(catalogStockLabel({ stock: 4, lowStockAt: 3 }, "low")).toBeNull();
    // Limite 0 desativa o alerta, como no app.
    expect(catalogStockLabel({ stock: 1, lowStockAt: 0 }, "low")).toBeNull();
  });

  it("esgotado não tem selo em nenhum modo", () => {
    expect(catalogStockLabel({ stock: 0, lowStockAt: 3 }, "low")).toBeNull();
    expect(catalogStockLabel({ stock: 0, lowStockAt: 3 }, "exact")).toBeNull();
  });

  it("modo vindo do banco fora do contrato cai no padrão low", () => {
    expect(normalizeCatalogStockDisplay("none")).toBe("none");
    expect(normalizeCatalogStockDisplay("exact")).toBe("exact");
    expect(normalizeCatalogStockDisplay("low")).toBe("low");
    expect(normalizeCatalogStockDisplay(undefined)).toBe("low");
    expect(normalizeCatalogStockDisplay("outra-coisa")).toBe("low");
  });
});

describe("caminhos das cópias públicas", () => {
  it("logo e foto seguem o contrato do bucket catalog-photos", () => {
    expect(catalogLogoPath("loja1")).toBe("loja1/logo.jpg");
    expect(catalogProductPhotoPath("loja1", "prod1", "loja1/prod1/abc-123.jpg")).toBe(
      "loja1/prod1/abc-123.jpg",
    );
    expect(catalogProductPrefix("loja1", "prod1")).toBe("loja1/prod1");
    expect(catalogStorePrefix("loja1")).toBe("loja1");
  });
});

describe("máscaras do catálogo ao digitar", () => {
  it("slug: minúsculas sem acento, espaço vira hífen, hífen final preservado", () => {
    expect(formatCatalogSlugInput("Ana Modas")).toBe("ana-modas");
    expect(formatCatalogSlugInput("Ana ")).toBe("ana-");
    expect(formatCatalogSlugInput("Calçados & Cia")).toBe("calcados-cia");
    expect(
      formatCatalogSlugInput("uma loja com nome bem comprido mesmo").length,
    ).toBeLessThanOrEqual(30);
  });

  it("telefone: brasileiro ganha máscara, internacional fica como digitado", () => {
    expect(formatCatalogPhoneInput("11987654321")).toBe("(11) 98765-4321");
    expect(formatCatalogPhoneInput("+55 11 98765-4321")).toBe("+55 11 98765-4321");
    expect(normalizeCatalogPhone(formatCatalogPhoneInput("11987654321"))).toBe("5511987654321");
  });
});
