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
export const PRO_MESSAGE =
  "Este recurso faz parte do plano Pro. No Pro você tem produtos ilimitados, até 5 fotos, catálogo por link, código de barras, exportação, recibo em PDF e compartilhamento com foto sem limite.";
