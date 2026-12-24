/**
 * Lógica pura do calendário próprio do app (sem biblioteca nativa):
 * grade do mês, nomes em português e validações de data da venda e
 * vencimento da venda a prazo. Todas as comparações são por dia local, sem
 * hora — a usuária escolhe um dia, não um instante.
 */

export const MONTH_NAMES_PT = [
  "janeiro",
  "fevereiro",
  "março",
  "abril",
  "maio",
  "junho",
  "julho",
  "agosto",
  "setembro",
  "outubro",
  "novembro",
  "dezembro",
] as const;

/** Cabeçalho da grade, domingo primeiro (padrão brasileiro). */
export const WEEKDAY_LABELS_PT = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"] as const;

const WEEKDAY_NAMES_PT = [
  "domingo",
  "segunda-feira",
  "terça-feira",
  "quarta-feira",
  "quinta-feira",
  "sexta-feira",
  "sábado",
] as const;

/** Mesmo dia, zerando a hora (comparação só de data). */
export function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

export function todayStart(now: Date = new Date()): Date {
  return startOfDay(now);
}

/** Date local -> yyyy-MM-dd (coluna date do banco, sem fuso). */
export function toISODate(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

/** yyyy-MM-dd -> Date local à meia-noite; null se inválida. */
export function parseISODate(value: string | null | undefined): Date | null {
  if (!value) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return toISODate(date) === value ? date : null;
}

export function isSameDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

/** Negativo se a < b, 0 no mesmo dia, positivo se a > b (só a data). */
export function compareDays(a: Date, b: Date): number {
  return startOfDay(a).getTime() - startOfDay(b).getTime();
}

export function addDays(date: Date, days: number): Date {
  const result = startOfDay(date);
  result.setDate(result.getDate() + days);
  return result;
}

/** Mês deslocado, sempre no dia 1 (evita transbordar 31 -> mês seguinte). */
export function addMonths(
  year: number,
  month: number,
  delta: number,
): { year: number; month: number } {
  const total = year * 12 + month + delta;
  return { year: Math.floor(total / 12), month: ((total % 12) + 12) % 12 };
}

export type CalendarCell = {
  date: Date;
  /** false nos dias de preenchimento do mês anterior/seguinte. */
  inMonth: boolean;
};

/**
 * Grade do mês em semanas completas (domingo a sábado), incluindo os
 * dias de preenchimento dos meses vizinhos. Sempre 4–6 semanas.
 */
export function monthGrid(year: number, month: number): CalendarCell[][] {
  const first = new Date(year, month, 1);
  const start = addDays(first, -first.getDay());
  const last = new Date(year, month + 1, 0);
  const weeks = Math.ceil((first.getDay() + last.getDate()) / 7);
  return Array.from({ length: weeks }, (_, week) =>
    Array.from({ length: 7 }, (_, weekday) => {
      const date = addDays(start, week * 7 + weekday);
      return { date, inMonth: date.getMonth() === month };
    }),
  );
}

/** "dezembro de 2026" para o título do calendário. */
export function monthTitle(year: number, month: number): string {
  return `${MONTH_NAMES_PT[month]} de ${year}`;
}

/** "terça-feira, 22 de dezembro de 2026" (leitor de tela). */
export function fullDateLabel(date: Date): string {
  return `${WEEKDAY_NAMES_PT[date.getDay()]}, ${date.getDate()} de ${MONTH_NAMES_PT[date.getMonth()]} de ${date.getFullYear()}`;
}

/** Dia fora do intervalo permitido do campo (mínimo/máximo inclusivos). */
export function isDayDisabled(date: Date, minimumDate?: Date, maximumDate?: Date): boolean {
  if (minimumDate && compareDays(date, minimumDate) < 0) return true;
  if (maximumDate && compareDays(date, maximumDate) > 0) return true;
  return false;
}

/**
 * Data da venda: obrigatória e nunca futura (venda que ainda não
 * aconteceu não se registra; venda antiga, sim). Retorna a mensagem
 * de erro em português ou null se estiver válida.
 */
export function saleDateError(saleDate: Date | null, today: Date = todayStart()): string | null {
  if (!saleDate) return "Informe a data da venda.";
  if (compareDays(saleDate, today) > 0) {
    return "A data da venda não pode estar no futuro. Escolha hoje ou um dia anterior.";
  }
  return null;
}

/**
 * Vencimento da venda a prazo: obrigatório e nunca no passado ao criar ou ao
 * trocar a data. Exceção de edição: se a venda antiga já está vencida
 * e o vencimento não foi alterado, manter a data original é permitido
 * (senão editar qualquer outra coisa travaria sem saída); trocar para
 * outra data passada, não.
 */
export function dueDateError(
  dueDate: Date | null,
  today: Date = todayStart(),
  originalDueDate?: Date | null,
): string | null {
  if (!dueDate) return "Informe a data de vencimento da venda a prazo.";
  if (compareDays(dueDate, today) < 0) {
    if (originalDueDate && isSameDay(dueDate, originalDueDate)) return null;
    return "A data de vencimento da venda a prazo não pode estar no passado. Escolha hoje ou um dia futuro.";
  }
  return null;
}

/**
 * Vencimento sugerido ao escolher A prazo: +30 dias da data da venda,
 * mas nunca antes de hoje (venda antiga lançada hoje não nasce vencida).
 */
export function suggestedDueDate(saleDate: Date, today: Date = todayStart()): Date {
  const suggested = addDays(saleDate, 30);
  return compareDays(suggested, today) < 0 ? startOfDay(today) : suggested;
}
