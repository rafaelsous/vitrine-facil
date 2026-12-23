const currencyFormatter = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
});

export const money = (value: number) => currencyFormatter.format(value);

/**
 * Converte um valor digitado em pt-BR ("1.234,56", "49,90", "49.90")
 * para número. Retorna NaN quando o texto não é um valor válido.
 */
export function parseMoney(value: string): number {
  const cleaned = value.trim().replace(/[R$\s]/g, "");
  if (!cleaned) return Number.NaN;
  const normalized = cleaned.includes(",") ? cleaned.replace(/\./g, "").replace(",", ".") : cleaned;
  if (!/^-?\d+(\.\d+)?$/.test(normalized)) return Number.NaN;
  return Number(normalized);
}

/** Converte texto para inteiro; retorna NaN se não for inteiro válido. */
export function parseInteger(value: string): number {
  const cleaned = value.trim();
  if (!/^-?\d+$/.test(cleaned)) return Number.NaN;
  return Number(cleaned);
}

/** Remove acentos e normaliza caixa para busca ("calca" acha "calça"). */
export function normalizeSearch(value: string): string {
  return value.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
}

/**
 * Máscara monetária enquanto digita: os dígitos viram centavos.
 * "4990" -> "49,90"; "123456" -> "1.234,56". Vazio continua vazio.
 */
export function formatMoneyInput(value: string): string {
  const digits = value.replace(/\D/g, "").replace(/^0+(?=\d)/, "");
  if (!digits) return "";
  const cents = digits.padStart(3, "0");
  const integerDigits = cents.slice(0, -2);
  const groups: string[] = [];
  for (let end = integerDigits.length; end > 0; end -= 3) {
    groups.unshift(integerDigits.slice(Math.max(0, end - 3), end));
  }
  return `${groups.join(".")},${cents.slice(-2)}`;
}

/** Formata um número já conhecido para o campo monetário ("49,90"). */
export function moneyInputValue(value: number): string {
  if (!Number.isFinite(value) || value === 0) return "";
  return formatMoneyInput(String(Math.round(value * 100)));
}

/** Slug seguro para nome de arquivo ("Ana Modas" -> "ana-modas"). */
export function slugify(value: string): string {
  const dashed = normalizeSearch(value).replace(/[^a-z0-9]+/g, "-");
  let start = 0;
  let end = dashed.length;
  while (start < end && dashed[start] === "-") start += 1;
  while (end > start && dashed[end - 1] === "-") end -= 1;
  return dashed.slice(start, end);
}

/**
 * Máscara de quantidade inteira enquanto digita: só dígitos, sem zeros
 * à esquerda ("007" -> "7"; "0" continua "0"). O valor salvo segue
 * sendo o número parseado desse texto.
 */
export function formatIntegerInput(value: string): string {
  const digits = value.replace(/\D/g, "").replace(/^0+(?=\d)/, "");
  return digits.slice(0, 9);
}

/**
 * Máscara de e-mail enquanto digita: sem espaços e em minúsculas, que
 * é como o login é salvo/comparado.
 */
export function formatEmailInput(value: string): string {
  return value.replace(/\s/g, "").toLowerCase();
}
