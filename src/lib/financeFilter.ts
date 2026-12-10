type EntryLike = { type: "income" | "expense"; amount: number; date: string };

/** Filtra movimentações pelo período, inclusivo nos dois extremos. */
export function filterEntriesByDate<T extends EntryLike>(
  entries: T[],
  startDate: Date | null,
  endDate: Date | null,
): T[] {
  return entries.filter((entry) => {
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

export function summarizeEntries(entries: EntryLike[]) {
  const income = entries
    .filter((entry) => entry.type === "income")
    .reduce((total, entry) => total + entry.amount, 0);
  const expenses = entries
    .filter((entry) => entry.type === "expense")
    .reduce((total, entry) => total + entry.amount, 0);
  return { income, expenses, balance: income - expenses };
}
