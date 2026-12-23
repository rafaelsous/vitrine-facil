/**
 * Ordem natural de tamanhos, do menor para o maior.
 *
 * Pedido do Rafael (2026-12-23): no catálogo por link — e, por
 * consistência, em todo o app — as variantes aparecem ordenadas:
 * numéricas crescentes (35, 36, 37; meios números como 35,5 entram
 * entre 35 e 36) e letras na ordem conhecida (PP, P, M, G, GG, XG…).
 * "Único" e rótulos desconhecidos vêm depois, em ordem alfabética.
 *
 * A mesma regra está espelhada em docs/loja.js (página pública não
 * importa código do app). Se mudar aqui, mude lá.
 */

/** Letras e palavras de tamanho, da menor para a maior. */
const LETTER_ORDER: Record<string, number> = {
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

const SINGLE_SIZE = new Set(["UNICO", "UNICA", "TU", "TAMANHOUNICO", "U"]);

function normalizeLabel(label: string): string {
  return label
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/[\s_-]+/g, "")
    .trim();
}

/** Valor numérico do rótulo ("35", "35,5", "35.5", "35½"), ou null. */
function numericValue(label: string): number | null {
  const text = label.trim().replace("½", ",5");
  const match = /^(\d+)(?:[.,](\d+))?$/.exec(text);
  if (!match) return null;
  return Number(`${match[1]}.${match[2] ?? "0"}`);
}

type SizeKey = { group: number; value: number; text: string };

function sizeKey(label: string): SizeKey {
  const numeric = numericValue(label);
  if (numeric !== null) return { group: 0, value: numeric, text: label };
  const normalized = normalizeLabel(label);
  if (normalized in LETTER_ORDER) {
    return { group: 1, value: LETTER_ORDER[normalized], text: label };
  }
  if (SINGLE_SIZE.has(normalized)) return { group: 2, value: 0, text: label };
  return { group: 3, value: 0, text: label };
}

/** Compara dois rótulos de tamanho: menor primeiro. */
export function compareSizeLabels(a: string, b: string): number {
  const keyA = sizeKey(a);
  const keyB = sizeKey(b);
  if (keyA.group !== keyB.group) return keyA.group - keyB.group;
  if (keyA.value !== keyB.value) return keyA.value - keyB.value;
  return keyA.text.localeCompare(keyB.text, "pt-BR", { numeric: true, sensitivity: "base" });
}

/**
 * Cópia das variantes ordenada do menor para o maior tamanho.
 * Estável: rótulos equivalentes mantêm a ordem original.
 */
export function sortVariantsBySize<T extends { label: string }>(variants: readonly T[]): T[] {
  return variants
    .map((variant, index) => ({ variant, index }))
    .sort((a, b) => compareSizeLabels(a.variant.label, b.variant.label) || a.index - b.index)
    .map((entry) => entry.variant);
}
