/**
 * Catálogo por link (Fase 2): regras puras compartilhadas entre a
 * configuração no app (aba Conta), o interruptor do produto e a página
 * pública. Sem acesso a rede/banco aqui — só validação, normalização
 * e montagem de textos/caminhos, para poder testar tudo isolado.
 *
 * Contrato com o banco (migration 0011): slug único
 * ^[a-z0-9]+(-[a-z0-9]+)*$ com 3–30 caracteres, catalog_enabled,
 * catalog_whatsapp (só dígitos, com DDI), catalog_stock_display
 * ('none' | 'low' | 'exact', padrão 'low'), products.visible_in_catalog
 * e bucket público catalog-photos com cópias em {store_id}/logo.jpg e
 * {store_id}/{product_id}/{arquivo}.jpg.
 */
import { money, slugify } from "./format";
import { formatPhoneInput } from "./customers";
import { isLowStock } from "./stock";
import { sortVariantsBySize } from "./sizeOrder";

/**
 * Base do link público. Hoje GitHub Pages (mesmo lugar das páginas da
 * Play); se um dia houver domínio próprio, troca só esta constante.
 */
export const CATALOG_BASE_URL = "https://rafaelsous.github.io/vitrine-facil/loja.html";

export const CATALOG_SLUG_MIN_LENGTH = 3;
export const CATALOG_SLUG_MAX_LENGTH = 30;
const CATALOG_SLUG_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;

export type CatalogStockDisplay = "none" | "low" | "exact";

export const CATALOG_STOCK_DISPLAY_LABEL: Record<CatalogStockDisplay, string> = {
  none: "Não mostrar",
  low: "Últimas peças",
  exact: "Quantidade exata",
};

/** Valor vindo do banco/cache: qualquer coisa fora do contrato vira o padrão. */
export function normalizeCatalogStockDisplay(value: unknown): CatalogStockDisplay {
  return value === "none" || value === "exact" ? value : "low";
}

/**
 * Normaliza um texto para o formato de slug: sem acento, minúsculas,
 * qualquer sequência fora de [a-z0-9] vira um hífen, sem hífen nas
 * pontas e no máximo 30 caracteres. "Ana Modas!" -> "ana-modas".
 */
export function normalizeCatalogSlug(value: string): string {
  const slug = slugify(value).slice(0, CATALOG_SLUG_MAX_LENGTH);
  return slug.endsWith("-") ? slug.slice(0, -1) : slug;
}

/**
 * Sugestão de apelido a partir do nome da loja. Nome curto demais
 * ("Lo") ganha o sufixo "-loja" para atingir o mínimo; nome sem
 * letras/números não sugere nada (campo fica para ela preencher).
 */
export function suggestCatalogSlug(storeName: string): string {
  const slug = normalizeCatalogSlug(storeName);
  if (!slug) return "";
  if (slug.length >= CATALOG_SLUG_MIN_LENGTH) return slug;
  return normalizeCatalogSlug(`${slug}-loja`);
}

/**
 * Valida o apelido como ele será salvo (sem normalizar em silêncio:
 * quem digitou "Ana Modas" precisa ver o que corrigir). Retorna a
 * mensagem de erro em português, ou null quando está válido.
 */
export function validateCatalogSlug(slug: string): string | null {
  const trimmed = slug.trim();
  if (!trimmed) return "Escolha um apelido para a loja: ele vira o endereço do catálogo.";
  if (trimmed.length < CATALOG_SLUG_MIN_LENGTH) {
    return `O apelido precisa ter pelo menos ${CATALOG_SLUG_MIN_LENGTH} caracteres.`;
  }
  if (trimmed.length > CATALOG_SLUG_MAX_LENGTH) {
    return `O apelido pode ter no máximo ${CATALOG_SLUG_MAX_LENGTH} caracteres.`;
  }
  if (!CATALOG_SLUG_PATTERN.test(trimmed)) {
    return "Use só letras minúsculas, números e hífen, sem acento, espaço ou hífen no começo/fim.";
  }
  return null;
}

export function isValidCatalogSlug(slug: string): boolean {
  return validateCatalogSlug(slug) === null;
}

/** Link público do catálogo da loja. */
export function catalogLink(slug: string): string {
  return `${CATALOG_BASE_URL}?loja=${encodeURIComponent(slug.trim())}`;
}

/**
 * Normaliza o telefone público do WhatsApp para só dígitos com DDI,
 * como o wa.me espera. Aceita a entrada formatada ("(11) 98765-4321",
 * "+55 11 98765-4321", "0055..."): número brasileiro sem DDI (10 ou
 * 11 dígitos) ganha o 55. Vazio vira null (telefone é opcional: sem
 * ele o catálogo é só vitrine). Retorna undefined quando o número não
 * fecha — quem chama mostra o erro de validateCatalogPhone.
 */
export function normalizeCatalogPhone(value: string): string | null | undefined {
  let digits = value.replace(/\D/g, "");
  if (!digits) return null;
  // Sem "+" ou "00", o número é brasileiro: "98765-4321" (sem DDD)
  // não pode virar um DDI estrangeiro inventado.
  const explicitInternational = value.trim().startsWith("+") || digits.startsWith("00");
  if (digits.startsWith("00")) digits = digits.slice(2);
  // Brasileiro sem DDI: DDD (2) + fixo (8) ou celular (9).
  if (digits.length === 10 || digits.length === 11) digits = `55${digits}`;
  if (digits.startsWith("55")) {
    const national = digits.slice(2);
    if (national.length !== 10 && national.length !== 11) return undefined;
    const areaCode = Number(national.slice(0, 2));
    if (areaCode < 11 || areaCode > 99) return undefined;
    // Celular brasileiro tem 9 dígitos e começa com 9.
    if (national.length === 11 && national[2] !== "9") return undefined;
    return digits;
  }
  // Outro país já com DDI explícito: formato internacional (a
  // constraint do banco aceita de 10 a 15 dígitos).
  if (explicitInternational && digits.length >= 10 && digits.length <= 15) return digits;
  return undefined;
}

/** Erro do telefone público em português, ou null (vazio é válido). */
export function validateCatalogPhone(value: string): string | null {
  if (!value.trim()) return null;
  if (normalizeCatalogPhone(value) === undefined) {
    return "Confira o telefone: informe DDD e número, ex.: (11) 98765-4321.";
  }
  return null;
}

/** Exibe os dígitos salvos no formato brasileiro, para o campo da Conta. */
export function formatCatalogPhone(digits: string | null | undefined): string {
  if (!digits) return "";
  if (digits.startsWith("55") && (digits.length === 12 || digits.length === 13)) {
    const national = digits.slice(2);
    const area = national.slice(0, 2);
    const rest = national.slice(2);
    const splitAt = rest.length - 4;
    return `(${area}) ${rest.slice(0, splitAt)}-${rest.slice(splitAt)}`;
  }
  return `+${digits}`;
}

/**
 * Mensagem pronta do botão "Pedir pelo WhatsApp" da página pública.
 * Com tamanho escolhido, ele vai na mensagem; sem tamanho, a cliente
 * pergunta quais há. Asteriscos são o negrito do WhatsApp.
 */
export function buildCatalogWhatsAppMessage(product: {
  name: string;
  price: number;
  size?: string | null;
}): string {
  const size = product.size?.trim();
  if (size) {
    return `Oi! Vi o *${product.name}* (tam. ${size}) por ${money(product.price)} no catálogo e quero saber mais.`;
  }
  return `Oi! Vi o *${product.name}* por ${money(product.price)} no catálogo. Quais tamanhos você tem?`;
}

/** Link wa.me com a mensagem pronta (telefone já normalizado). */
export function catalogWhatsAppLink(phoneDigits: string, message: string): string {
  return `https://wa.me/${phoneDigits}?text=${encodeURIComponent(message)}`;
}

type CatalogProductInfo = {
  visibleInCatalog?: boolean | null;
  stock: number;
  lowStockAt: number;
};

/**
 * Espelho da regra da página pública: produto oculto pela lojista ou
 * esgotado (estoque total 0) não aparece no catálogo.
 */
export function isProductInCatalog(product: CatalogProductInfo): boolean {
  return product.visibleInCatalog !== false && product.stock > 0;
}

/** Tamanhos que aparecem no catálogo: só os com estoque. */
export function catalogVariants<T extends { label: string; stock: number }>(variants: T[]): T[] {
  return sortVariantsBySize(variants).filter((variant) => variant.stock > 0);
}

/**
 * Selo de estoque do catálogo conforme o modo escolhido na Conta:
 * - 'none': nunca mostra;
 * - 'low' (padrão): "Últimas peças" quando atinge o limite de
 *   estoque baixo do produto, sem expor a quantidade;
 * - 'exact': a quantidade ("3 un.").
 * Esgotado não tem selo: o produto some do catálogo.
 */
export function catalogStockLabel(
  product: { stock: number; lowStockAt: number },
  display: CatalogStockDisplay,
): string | null {
  if (product.stock <= 0 || display === "none") return null;
  if (display === "exact") return `${product.stock} un.`;
  return isLowStock(product) ? "Últimas peças" : null;
}

/** Cópia pública da logo no bucket catalog-photos. */
export function catalogLogoPath(storeId: string): string {
  return `${storeId}/logo.jpg`;
}

/**
 * Cópia pública de uma foto do produto: mesmo nome de arquivo do
 * caminho privado ({store_id}/{product_id}/{arquivo}.jpg), então
 * sincronizar é copiar 1:1 e apagar é listar a pasta do produto.
 */
export function catalogProductPhotoPath(
  storeId: string,
  productId: string,
  privatePath: string,
): string {
  const fileName = privatePath.split("/").filter(Boolean).pop() ?? privatePath;
  return `${storeId}/${productId}/${fileName}`;
}

/** Pasta das cópias públicas de um produto (para listar/apagar). */
export function catalogProductPrefix(storeId: string, productId: string): string {
  return `${storeId}/${productId}`;
}

/** Pasta de todas as cópias públicas da loja (desligar apaga tudo). */
export function catalogStorePrefix(storeId: string): string {
  return storeId;
}

/**
 * Máscara do apelido enquanto digita: minúsculas sem acento, espaços e
 * símbolos viram hífen, no máximo 30 caracteres. Hífen no fim é
 * preservado durante a digitação ("ana-" a caminho de "ana-modas");
 * a validação final continua sendo a de validateCatalogSlug.
 */
export function formatCatalogSlugInput(value: string): string {
  const slug = slugify(value).slice(0, CATALOG_SLUG_MAX_LENGTH);
  if (
    /[\s_-]$/.test(value) &&
    slug &&
    !slug.endsWith("-") &&
    slug.length < CATALOG_SLUG_MAX_LENGTH
  ) {
    return `${slug}-`;
  }
  return slug;
}

/**
 * Máscara do WhatsApp público enquanto digita: número brasileiro ganha
 * a máscara (DD) 9XXXX-XXXX; entrada internacional explícita (+55...,
 * 0055...) fica como digitada, para a máscara nacional não mutilar o
 * DDI. O valor salvo continua só dígitos com DDI
 * (normalizeCatalogPhone).
 */
export function formatCatalogPhoneInput(value: string): string {
  const trimmed = value.trimStart();
  const digits = value.replace(/\D/g, "");
  if (trimmed.startsWith("+") || digits.startsWith("00")) return value;
  return formatPhoneInput(value);
}
