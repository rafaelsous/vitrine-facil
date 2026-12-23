import { money } from "./format";
import { sortVariantsBySize } from "./sizeOrder";

export type ShareableProduct = {
  name: string;
  price: number;
  variants: { label: string; stock: number }[];
};

/**
 * Texto inicial da mensagem de WhatsApp do produto. É só o ponto de
 * partida: a usuária edita antes de enviar (promoção, época do ano).
 * Os asteriscos são o negrito do WhatsApp.
 */
export function buildProductShareMessage(product: ShareableProduct): string {
  const lines = [
    "Olá! Separei este produto para você:",
    `*${product.name}* — ${money(product.price)}`,
  ];
  const availableSizes = sortVariantsBySize(product.variants)
    .filter((variant) => variant.stock > 0)
    .map((variant) => variant.label);
  if (availableSizes.length > 0) {
    lines.push(`Tamanhos disponíveis: ${availableSizes.join(", ")}`);
  }
  lines.push("Qualquer dúvida, é só chamar!");
  return lines.join("\n");
}

/** Cancelar o compartilhamento não é erro e não deve gerar aviso. */
export function isShareCancelled(error: unknown): boolean {
  const message =
    error instanceof Error
      ? error.message
      : String((error as { message?: unknown })?.message ?? "");
  return /cancel/i.test(message);
}
