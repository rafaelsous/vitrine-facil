export type StorePlan = "free" | "pro";
export const FREE_PRODUCT_LIMIT = 20;
export const FREE_PHOTO_LIMIT = 1;
export const PRO_PHOTO_LIMIT = 5;
export const FREE_WHATSAPP_PHOTO_SHARES = 10;
export function normalizePlan(value: unknown): StorePlan {
  return value === "pro" ? "pro" : "free";
}
export function isPro(plan?: StorePlan) {
  return plan !== "free"; // sem migration/cache antigo: não trava ninguém
}
export function photoLimit(plan?: StorePlan) {
  return isPro(plan) ? PRO_PHOTO_LIMIT : FREE_PHOTO_LIMIT;
}
export function canAddProduct(plan: StorePlan | undefined, count: number) {
  return isPro(plan) || count < FREE_PRODUCT_LIMIT;
}
export function monthKey(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}
export function sharesRemaining(
  plan: StorePlan | undefined,
  month: string | null | undefined,
  count: number | undefined,
  now = new Date(),
) {
  if (isPro(plan)) return Number.POSITIVE_INFINITY;
  const used = month === monthKey(now) ? (count ?? 0) : 0;
  return Math.max(0, FREE_WHATSAPP_PHOTO_SHARES - used);
}
/** Benefícios do Pro em tópicos curtos, para a folha do gate visual. */
export const PRO_BENEFITS = [
  "Produtos ilimitados e até 5 fotos por produto",
  "Catálogo por link com pedido no WhatsApp",
  "Código de barras, etiqueta e leitura na venda",
  "Exportação em CSV e recibo em PDF",
  "Investido em mercadorias e financeiro completo",
  "Compartilhamento com foto sem limite",
  "Mais de uma loja",
] as const;
