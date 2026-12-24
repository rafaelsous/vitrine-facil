import {
  addMonths,
  dueDateError,
  fullDateLabel,
  isDayDisabled,
  monthGrid,
  monthTitle,
  parseISODate,
  saleDateError,
  suggestedDueDate,
  toISODate,
} from "../lib/calendar";

const today = new Date(2026, 11, 22); // 22/12/2026

describe("grade do mês", () => {
  it("dezembro/2026 começa no domingo 29/11 e tem 5 semanas", () => {
    const weeks = monthGrid(2026, 11);
    expect(weeks).toHaveLength(5);
    expect(weeks[0]).toHaveLength(7);
    expect(toISODate(weeks[0][0].date)).toBe("2026-11-29");
    expect(weeks[0][0].inMonth).toBe(false);
    expect(toISODate(weeks[0][2].date)).toBe("2026-12-01");
    expect(weeks[0][2].inMonth).toBe(true);
    const lastWeek = weeks[weeks.length - 1];
    expect(toISODate(lastWeek[6].date)).toBe("2027-01-02");
  });

  it("fevereiro bissexto tem 29 dias dentro do mês", () => {
    const days = monthGrid(2028, 1)
      .flat()
      .filter((cell) => cell.inMonth);
    expect(days).toHaveLength(29);
  });

  it("título e rótulo completo em português", () => {
    expect(monthTitle(2026, 11)).toBe("dezembro de 2026");
    expect(fullDateLabel(today)).toBe("terça-feira, 22 de dezembro de 2026");
  });

  it("navegação de mês atravessa o ano", () => {
    expect(addMonths(2026, 11, 1)).toEqual({ year: 2027, month: 0 });
    expect(addMonths(2026, 0, -1)).toEqual({ year: 2025, month: 11 });
  });
});

describe("conversão ISO", () => {
  it("ida e volta sem virar o dia", () => {
    expect(toISODate(today)).toBe("2026-12-22");
    expect(parseISODate("2026-12-22")?.getDate()).toBe(22);
    expect(parseISODate("2026-02-31")).toBeNull();
    expect(parseISODate(null)).toBeNull();
    expect(parseISODate("22/12/2026")).toBeNull();
  });
});

describe("limites do calendário", () => {
  it("desabilita antes do mínimo e depois do máximo, limites inclusivos", () => {
    expect(isDayDisabled(new Date(2026, 11, 21), today)).toBe(true);
    expect(isDayDisabled(today, today)).toBe(false);
    expect(isDayDisabled(new Date(2026, 11, 23), undefined, today)).toBe(true);
    expect(isDayDisabled(today, undefined, today)).toBe(false);
  });
});

describe("data da venda", () => {
  it("hoje e passado são válidos; futuro é recusado", () => {
    expect(saleDateError(today, today)).toBeNull();
    expect(saleDateError(new Date(2026, 10, 30), today)).toBeNull();
    expect(saleDateError(new Date(2026, 11, 23), today)).toContain("futuro");
    expect(saleDateError(null, today)).toContain("Informe");
  });
});

describe("vencimento da venda a prazo", () => {
  it("hoje e futuro são válidos; passado é recusado", () => {
    expect(dueDateError(today, today)).toBeNull();
    expect(dueDateError(new Date(2027, 0, 20), today)).toBeNull();
    expect(dueDateError(new Date(2026, 11, 21), today)).toContain("passado");
    expect(dueDateError(null, today)).toContain("Informe");
  });

  it("edição mantém vencimento original já vencido, mas não troca para outro passado", () => {
    const original = new Date(2026, 11, 10);
    expect(dueDateError(original, today, original)).toBeNull();
    expect(dueDateError(new Date(2026, 11, 15), today, original)).toContain("passado");
    expect(dueDateError(new Date(2027, 0, 10), today, original)).toBeNull();
  });

  it("sugerido é +30 dias da venda, nunca antes de hoje", () => {
    expect(toISODate(suggestedDueDate(today, today))).toBe("2027-01-21");
    expect(toISODate(suggestedDueDate(new Date(2026, 10, 1), today))).toBe("2026-12-22");
    expect(toISODate(suggestedDueDate(new Date(2026, 11, 1), today))).toBe("2026-12-31");
  });
});
