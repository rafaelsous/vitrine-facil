type EntryLike = { type: "income" | "expense"; amount: number; date: string };

export type EntryType = EntryLike["type"];

/**
 * Filtra movimentações por período e tipo, de forma cumulativa:
 * a lista traz só o que coincide com TODOS os filtros ativos.
 * Período inclusivo nos dois extremos. Nenhum tipo selecionado
 * (lista vazia) significa todos os tipos, respeitando o período.
 */
export function filterEntries<T extends EntryLike>(
  entries: T[],
  startDate: Date | null,
  endDate: Date | null,
  types: EntryType[],
): T[] {
  return entries.filter((entry) => {
    if (types.length > 0 && !types.includes(entry.type)) return false;
    const date = new Date(entry.date);
    if (startDate && date < startDate) return false;
    if (endDate) {
      const endOfDay = new Date(endDate);
      endOfDay.setHours(23, 59, 59, 999);
      if (date > endOfDay) return false;
    }
    return true;
  });
}

/** Filtra movimentações pelo período, inclusivo nos dois extremos. */
export function filterEntriesByDate<T extends EntryLike>(
  entries: T[],
  startDate: Date | null,
  endDate: Date | null,
): T[] {
  return filterEntries(entries, startDate, endDate, []);
}

export function summarizeEntries(entries: EntryLike[]) {
  const income = entries
    .filter((entry) => entry.type === "income")
    .reduce((total, entry) => total + entry.amount, 0);
  const expenses = entries
    .filter((entry) => entry.type === "expense")
    .reduce((total, entry) => total + entry.amount, 0);
  return { income, expenses, balance: income - expenses };
}
