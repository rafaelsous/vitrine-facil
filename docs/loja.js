// Página pública do catálogo por link (loja.html?loja=<slug>).
//
// Lê os dados da função pública get_public_catalog do Supabase usando a
// chave publicável (anon) de catalogo-config.js. Todo texto vindo do banco
// entra na página via textContent/createElement — nunca innerHTML — para
// nome de produto/loja não virar HTML.
//
// A lógica pura (busca sem acento, filtro, preço, mensagem do WhatsApp)
// fica separada do DOM e é exportada quando rodando em Node, para poder
// ser testada sem navegador. No navegador nada é exportado.
(function () {
  "use strict";

  // ---------------- Lógica pura ----------------

  function normalizeText(value) {
    return String(value == null ? "" : value)
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .trim();
  }

  function formatPrice(value) {
    if (value == null || value === "") return "";
    let number = typeof value === "number" ? value : Number(value);
    if (!Number.isFinite(number)) return "";
    return number.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  }

  function initialOf(name) {
    let text = String(name == null ? "" : name).trim();
    return text ? text.charAt(0).toUpperCase() : "?";
  }

  function categoriesOf(products) {
    let seen = {};
    let categories = [];
    (products || []).forEach(function (product) {
      let category = product && product.category ? String(product.category).trim() : "";
      if (category && !seen[category]) {
        seen[category] = true;
        categories.push(category);
      }
    });
    return categories.sort(function (a, b) {
      return a.localeCompare(b, "pt-BR");
    });
  }

  function filterProducts(products, query, category) {
    let needle = normalizeText(query);
    return (products || []).filter(function (product) {
      if (!product) return false;
      if (category && String(product.category || "") !== category) return false;
      if (!needle) return true;
      let haystack = normalizeText(
        [product.name, product.category, product.color].filter(Boolean).join(" "),
      );
      return needle.split(/\s+/).every(function (word) {
        return haystack.indexOf(word) !== -1;
      });
    });
  }

  // Selo de estoque do cartão/detalhe, conforme a opção da loja:
  // "low" -> "Últimas peças" só quando o banco marca lowStock;
  // "exact" -> quantidade; "none" (ou outro) -> nada.
  function stockLabel(product, stockDisplay) {
    if (!product) return "";
    if (stockDisplay === "low") {
      return product.lowStock ? "Últimas peças" : "";
    }
    if (stockDisplay === "exact" && typeof product.stock === "number") {
      if (product.stock <= 0) return "";
      return product.stock === 1 ? "1 disponível" : product.stock + " disponíveis";
    }
    return "";
  }

  // Ordem natural de tamanhos, do menor para o maior (pedido do Rafael,
  // 2026-12-23): numéricas crescentes (35, 36, 37; 35,5 entre 35 e 36),
  // letras na ordem conhecida (PP, P, M, G, GG, XG…), "Único" e
  // desconhecidos depois, em ordem alfabética. Espelho de
  // src/lib/sizeOrder.ts — se mudar lá, mude aqui.
  const LETTER_ORDER = {
    PPP: 0,
    XXP: 1,
    PP: 2,
    XP: 3,
    XXS: 4,
    XS: 5,
    P: 6,
    PEQUENA: 6,
    PEQUENO: 6,
    S: 7,
    M: 8,
    MEDIA: 8,
    MEDIO: 8,
    G: 9,
    GRANDE: 9,
    L: 10,
    GG: 11,
    XG: 12,
    XL: 12,
    XGG: 13,
    EG: 14,
    XXL: 14,
    EGG: 15,
    XXXL: 15,
    G1: 16,
    G2: 17,
    G3: 18,
    G4: 19,
    G5: 20,
  };

  function sizeKey(label) {
    let text = String(label == null ? "" : label);
    let numeric = /^(\d+)(?:[.,](\d+))?$/.exec(text.trim().replace("½", ",5"));
    if (numeric) {
      return { group: 0, value: Number(numeric[1] + "." + (numeric[2] || "0")), text: text };
    }
    let normalized = normalizeText(text)
      .toUpperCase()
      .replace(/[\s_-]+/g, "");
    if (Object.prototype.hasOwnProperty.call(LETTER_ORDER, normalized)) {
      return { group: 1, value: LETTER_ORDER[normalized], text: text };
    }
    if (["UNICO", "UNICA", "TU", "TAMANHOUNICO", "U"].indexOf(normalized) !== -1) {
      return { group: 2, value: 0, text: text };
    }
    return { group: 3, value: 0, text: text };
  }

  function compareSizeLabels(a, b) {
    let keyA = sizeKey(a);
    let keyB = sizeKey(b);
    if (keyA.group !== keyB.group) return keyA.group - keyB.group;
    if (keyA.value !== keyB.value) return keyA.value - keyB.value;
    return keyA.text.localeCompare(keyB.text, "pt-BR", { numeric: true, sensitivity: "base" });
  }

  function sortVariants(variants) {
    return (variants || [])
      .map(function (variant, index) {
        return { variant: variant, index: index };
      })
      .sort(function (a, b) {
        return (
          compareSizeLabels(a.variant && a.variant.label, b.variant && b.variant.label) ||
          a.index - b.index
        );
      })
      .map(function (entry) {
        return entry.variant;
      });
  }

  function whatsappMessage(product, variantLabel) {
    let price = formatPrice(product && product.price);
    let message = "Oi! Vi o *" + String((product && product.name) || "") + "*";
    if (variantLabel) message += " (tam. " + variantLabel + ")";
    if (price) message += " por " + price;
    message += " no catálogo e quero saber mais.";
    let hasVariants = product && product.variants && product.variants.length > 0;
    if (hasVariants && !variantLabel) {
      message += " Quais tamanhos você tem disponíveis?";
    }
    return message;
  }

  function whatsappUrl(phoneDigits, product, variantLabel) {
    let digits = String(phoneDigits || "").replace(/\D/g, "");
    if (!digits) return "";
    return (
      "https://wa.me/" +
      digits +
      "?text=" +
      encodeURIComponent(whatsappMessage(product, variantLabel))
    );
  }

  function storeWhatsappUrl(phoneDigits, storeName) {
    let digits = String(phoneDigits || "").replace(/\D/g, "");
    if (!digits) return "";
    let message = "Oi! Vi o catálogo da *" + String(storeName || "") + "* e quero saber mais.";
    return "https://wa.me/" + digits + "?text=" + encodeURIComponent(message);
  }

  function publicPhotoUrl(supabaseUrl, path) {
    if (!supabaseUrl || !path) return "";
    let encoded = String(path).split("/").map(encodeURIComponent).join("/");
    return (
      String(supabaseUrl).replace(/\/+$/, "") +
      "/storage/v1/object/public/catalog-photos/" +
      encoded
    );
  }

  function isConfigured(config) {
    if (!config) return false;
    let url = String(config.SUPABASE_URL || "");
    let key = String(config.SUPABASE_ANON_KEY || "");
    return (
      /^https:\/\/.+/.test(url) &&
      url.indexOf("SEU-PROJETO") === -1 &&
      key.length > 0 &&
      key.indexOf("SUA_CHAVE") === -1
    );
  }

  function isValidSlug(slug) {
    return typeof slug === "string" && /^[a-z0-9-]{3,30}$/.test(slug);
  }

  let pure = {
    normalizeText: normalizeText,
    formatPrice: formatPrice,
    initialOf: initialOf,
    categoriesOf: categoriesOf,
    filterProducts: filterProducts,
    stockLabel: stockLabel,
    whatsappMessage: whatsappMessage,
    whatsappUrl: whatsappUrl,
    storeWhatsappUrl: storeWhatsappUrl,
    publicPhotoUrl: publicPhotoUrl,
    isConfigured: isConfigured,
    isValidSlug: isValidSlug,
    compareSizeLabels: compareSizeLabels,
    sortVariants: sortVariants,
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = pure;
  }
  if (typeof document === "undefined") return;

  // ---------------- Página (DOM) ----------------

  let config = typeof window !== "undefined" ? window.CATALOGO_CONFIG : null;

  let els = {
    carregando: document.getElementById("estado-carregando"),
    neutro: document.getElementById("estado-neutro"),
    catalogo: document.getElementById("catalogo"),
    logo: document.getElementById("loja-logo"),
    nome: document.getElementById("loja-nome"),
    whatsappLoja: document.getElementById("loja-whatsapp"),
    ferramentas: document.getElementById("ferramentas"),
    busca: document.getElementById("busca"),
    categorias: document.getElementById("categorias"),
    vazio: document.getElementById("estado-vazio"),
    vazioTexto: document.getElementById("estado-vazio-texto"),
    semResultado: document.getElementById("estado-sem-resultado"),
    limparBusca: document.getElementById("limpar-busca"),
    grade: document.getElementById("grade"),
    detalhe: document.getElementById("detalhe"),
    detalheFechar: document.getElementById("detalhe-fechar"),
    detalheFoto: document.getElementById("detalhe-foto"),
    fotoAnterior: document.getElementById("foto-anterior"),
    fotoProxima: document.getElementById("foto-proxima"),
    fotoContador: document.getElementById("foto-contador"),
    detalheNome: document.getElementById("detalhe-nome"),
    detalhePreco: document.getElementById("detalhe-preco"),
    detalheMeta: document.getElementById("detalhe-meta"),
    detalheEstoque: document.getElementById("detalhe-estoque"),
    detalheTamanhos: document.getElementById("detalhe-tamanhos"),
    detalheTamanhosOpcoes: document.getElementById("detalhe-tamanhos-opcoes"),
    detalhePedir: document.getElementById("detalhe-pedir"),
  };

  let state = {
    store: null,
    products: [],
    category: "",
    query: "",
    detailProduct: null,
    detailPhotoIndex: 0,
    detailVariant: "",
    lastFocused: null,
  };

  function el(tag, className, text) {
    let node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  function showNeutral() {
    els.carregando.hidden = true;
    els.catalogo.hidden = true;
    els.neutro.hidden = false;
  }

  // Foto pública com reserva para a inicial quando não há foto ou ela falha.
  function photoOrInitial(container, path, name, className) {
    container.replaceChildren();
    let url = publicPhotoUrl(config && config.SUPABASE_URL, path);
    if (!url) {
      container.appendChild(el("span", "foto-inicial", initialOf(name)));
      return;
    }
    let img = document.createElement("img");
    img.alt = name || "";
    img.loading = "lazy";
    if (className) img.className = className;
    img.addEventListener("error", function () {
      container.replaceChildren(el("span", "foto-inicial", initialOf(name)));
    });
    img.src = url;
    container.appendChild(img);
  }

  function variantChipText(variant) {
    let label = String((variant && variant.label) || "");
    if (
      state.store &&
      state.store.stockDisplay === "exact" &&
      variant &&
      typeof variant.stock === "number"
    ) {
      return label + " · " + variant.stock;
    }
    return label;
  }

  function renderCard(product) {
    let card = el("button", "cartao");
    card.type = "button";
    card.setAttribute("aria-label", "Ver detalhes de " + String(product.name || "produto"));

    let foto = el("span", "cartao-foto");
    let photos = Array.isArray(product.photos) ? product.photos : [];
    photoOrInitial(foto, photos[0], product.name);
    card.appendChild(foto);

    let corpo = el("span", "cartao-corpo");
    corpo.appendChild(el("span", "cartao-nome", String(product.name || "")));
    let price = formatPrice(product.price);
    if (price) corpo.appendChild(el("span", "cartao-preco", price));

    let variants = sortVariants(Array.isArray(product.variants) ? product.variants : []);
    if (variants.length > 0) {
      let tamanhos = el("span", "cartao-tamanhos");
      variants.forEach(function (variant) {
        tamanhos.appendChild(el("span", "chip-tamanho", variantChipText(variant)));
      });
      corpo.appendChild(tamanhos);
    }

    let label = stockLabel(product, state.store.stockDisplay);
    if (label) {
      let isBadge = state.store.stockDisplay === "low";
      corpo.appendChild(el("span", isBadge ? "selo-estoque" : "cartao-quantidade", label));
    }

    card.appendChild(corpo);
    card.addEventListener("click", function () {
      openDetail(product, card);
    });
    return card;
  }

  function renderGrid() {
    let visible = filterProducts(state.products, state.query, state.category);
    els.grade.replaceChildren.apply(els.grade, visible.map(renderCard));
    let hasProducts = state.products.length > 0;
    els.vazio.hidden = hasProducts;
    els.ferramentas.hidden = !hasProducts;
    els.semResultado.hidden = !(hasProducts && visible.length === 0);
    els.grade.hidden = visible.length === 0;
  }

  function renderCategories() {
    let categories = categoriesOf(state.products);
    els.categorias.replaceChildren();
    if (categories.length < 2) return;
    [""].concat(categories).forEach(function (category) {
      let chip = el("button", "chip-categoria", category || "Todas");
      chip.type = "button";
      chip.setAttribute("aria-pressed", state.category === category ? "true" : "false");
      chip.addEventListener("click", function () {
        state.category = category;
        renderCategories();
        renderGrid();
      });
      els.categorias.appendChild(chip);
    });
  }

  function renderStore() {
    let store = state.store;
    document.title = store.name + " — Catálogo";
    els.nome.textContent = store.name;
    photoOrInitial(els.logo, store.logoPath, store.name);

    let storeUrl = storeWhatsappUrl(store.whatsapp, store.name);
    if (storeUrl) {
      els.whatsappLoja.href = storeUrl;
      els.whatsappLoja.hidden = false;
    } else {
      els.whatsappLoja.hidden = true;
      els.whatsappLoja.removeAttribute("href");
    }

    if (state.products.length === 0) {
      els.vazioTexto.textContent = storeUrl
        ? "Novidades em breve — chama no WhatsApp para saber o que chegou."
        : "A loja ainda não colocou produtos no catálogo. Volte em breve.";
    }

    renderCategories();
    renderGrid();
    els.carregando.hidden = true;
    els.neutro.hidden = true;
    els.catalogo.hidden = false;
  }

  // ---------------- Detalhe ----------------

  function renderDetailPhoto() {
    let product = state.detailProduct;
    let photos = (Array.isArray(product.photos) ? product.photos : []).slice(0, 5);
    let hasMany = photos.length > 1;
    els.fotoAnterior.hidden = !hasMany;
    els.fotoProxima.hidden = !hasMany;
    els.fotoContador.hidden = !hasMany;
    if (hasMany) {
      els.fotoContador.textContent = state.detailPhotoIndex + 1 + " / " + photos.length;
    }
    photoOrInitial(els.detalheFoto, photos[state.detailPhotoIndex], product.name);
  }

  function updateOrderButton() {
    let url = whatsappUrl(state.store.whatsapp, state.detailProduct, state.detailVariant);
    if (url) {
      els.detalhePedir.href = url;
      els.detalhePedir.hidden = false;
    } else {
      els.detalhePedir.hidden = true;
      els.detalhePedir.removeAttribute("href");
    }
  }

  function openDetail(product, trigger) {
    state.detailProduct = product;
    state.detailPhotoIndex = 0;
    state.detailVariant = "";
    state.lastFocused = trigger || document.activeElement;

    els.detalheNome.textContent = String(product.name || "");
    els.detalhePreco.textContent = formatPrice(product.price);

    let meta = [product.category, product.color]
      .filter(function (value) {
        return value && String(value).trim();
      })
      .join(" · ");
    els.detalheMeta.textContent = meta;

    let label = stockLabel(product, state.store.stockDisplay);
    els.detalheEstoque.textContent = label;
    els.detalheEstoque.hidden = !label;

    let variants = sortVariants(Array.isArray(product.variants) ? product.variants : []);
    els.detalheTamanhos.hidden = variants.length === 0;
    els.detalheTamanhosOpcoes.replaceChildren();
    variants.forEach(function (variant) {
      let option = el("button", "tamanho-opcao", variantChipText(variant));
      option.type = "button";
      option.setAttribute("aria-pressed", "false");
      option.addEventListener("click", function () {
        let labelText = String(variant.label || "");
        state.detailVariant = state.detailVariant === labelText ? "" : labelText;
        Array.prototype.forEach.call(els.detalheTamanhosOpcoes.children, function (child) {
          child.setAttribute(
            "aria-pressed",
            child === option && state.detailVariant ? "true" : "false",
          );
        });
        updateOrderButton();
      });
      els.detalheTamanhosOpcoes.appendChild(option);
    });

    renderDetailPhoto();
    updateOrderButton();

    if (typeof els.detalhe.showModal === "function") {
      if (!els.detalhe.open) els.detalhe.showModal();
    } else {
      els.detalhe.setAttribute("open", "");
    }
    els.detalheFechar.focus();
  }

  function closeDetail() {
    if (typeof els.detalhe.close === "function" && els.detalhe.open) {
      els.detalhe.close();
    } else {
      els.detalhe.removeAttribute("open");
    }
  }

  function stepPhoto(delta) {
    let photos = (
      Array.isArray(state.detailProduct.photos) ? state.detailProduct.photos : []
    ).slice(0, 5);
    if (photos.length < 2) return;
    state.detailPhotoIndex = (state.detailPhotoIndex + delta + photos.length) % photos.length;
    renderDetailPhoto();
  }

  els.detalheFechar.addEventListener("click", closeDetail);
  els.fotoAnterior.addEventListener("click", function () {
    stepPhoto(-1);
  });
  els.fotoProxima.addEventListener("click", function () {
    stepPhoto(1);
  });
  els.detalhe.addEventListener("click", function (event) {
    // Clique no fundo (fora do conteúdo) fecha.
    if (event.target === els.detalhe) closeDetail();
  });
  els.detalhe.addEventListener("keydown", function (event) {
    if (event.key === "ArrowLeft") stepPhoto(-1);
    if (event.key === "ArrowRight") stepPhoto(1);
  });
  els.detalhe.addEventListener("close", function () {
    if (state.lastFocused && typeof state.lastFocused.focus === "function") {
      state.lastFocused.focus();
    }
  });

  els.busca.addEventListener("input", function () {
    state.query = els.busca.value;
    renderGrid();
  });
  els.limparBusca.addEventListener("click", function () {
    state.query = "";
    state.category = "";
    els.busca.value = "";
    renderCategories();
    renderGrid();
    els.busca.focus();
  });

  // ---------------- Carregamento ----------------

  function load() {
    let slug = new URLSearchParams(window.location.search).get("loja");
    if (!isConfigured(config) || !isValidSlug(slug)) {
      showNeutral();
      return;
    }

    let controller = typeof AbortController !== "undefined" ? new AbortController() : null;
    let timeout = controller
      ? setTimeout(function () {
          controller.abort();
        }, 15000)
      : null;

    fetch(String(config.SUPABASE_URL).replace(/\/+$/, "") + "/rest/v1/rpc/get_public_catalog", {
      method: "POST",
      headers: {
        apikey: config.SUPABASE_ANON_KEY,
        Authorization: "Bearer " + config.SUPABASE_ANON_KEY,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ p_slug: slug }),
      signal: controller ? controller.signal : undefined,
    })
      .then(function (response) {
        if (!response.ok) throw new Error("HTTP " + response.status);
        return response.json();
      })
      .then(function (data) {
        let catalog = Array.isArray(data) ? data[0] : data;
        if (
          !catalog ||
          !catalog.store ||
          typeof catalog.store.name !== "string" ||
          !Array.isArray(catalog.products)
        ) {
          showNeutral();
          return;
        }
        state.store = catalog.store;
        state.products = catalog.products;
        renderStore();
      })
      .catch(function () {
        showNeutral();
      })
      .then(function () {
        if (timeout) clearTimeout(timeout);
      });
  }

  load();
})();
