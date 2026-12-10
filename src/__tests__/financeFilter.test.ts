import { filterEntriesByDate, summarizeEntries } from "../lib/financeFilter";

const entries = [
  { type: "income" as const, amount: 100, date: "2026-12-01T10:00:00" },
  { type: "expense" as const, amount: 40, date: "2026-12-05T18:30:00" },
  { type: "income" as const, amount: 50, date: "2026-12-10T23:59:00" },
  { type: "income" as const, amount: 999, date: "2026-11-30T23:59:00" },
];

describe("filterEntriesByDate", () => {
  it("sem datas retorna tudo", () => {
    expect(filterEntriesByDate(entries, null, null)).toHaveLength(4);
  });

  it("período inclusivo nos dois extremos", () => {
    const result = filterEntriesByDate(entries, new Date(2026, 11, 1), new Date(2026, 11, 10));
    expect(result.map((entry) => entry.amount)).toEqual([100, 40, 50]);
  });

  it("só data inicial ou só data final", () => {
    expect(filterEntriesByDate(entries, new Date(2026, 11, 5), null)).toHaveLength(2);
    expect(filterEntriesByDate(entries, null, new Date(2026, 11, 1))).toHaveLength(2);
  });
});

describe("summarizeEntries", () => {
  it("soma entradas, saídas e saldo", () => {
    expect(summarizeEntries(entries.slice(0, 3))).toEqual({
      income: 150,
      expenses: 40,
      balance: 110,
    });
    expect(summarizeEntries([])).toEqual({ income: 0, expenses: 0, balance: 0 });
  });
});
