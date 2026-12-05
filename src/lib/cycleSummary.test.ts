import { describe, expect, it } from "vitest";
import {
  cardBillNotice,
  lastDayOfCycle,
  neighborCycles,
  cycleLabel,
  categoryShares,
  commitmentPercent,
  isEmptyCycle,
  normalizeCycleSummary,
  showLeftOver,
  spendingChange,
} from "./cycleSummary";

const base = normalizeCycleSummary({
  start_date: "2026-11-01",
  end_date: "2026-12-01",
  total_spent: "1000.50",
  expense_count: 10,
  previous_total_spent: 800,
  income: 0,
  invested: 0,
  left_over: -1000.5,
  installments_ahead: 0,
  installments_next_3_cycles: 0,
  average_income_3_cycles: 0,
  income_cycles: 0,
  has_card_account: false,
  has_card_expenses: false,
  by_category: [
    { category_id: "a", name: "Alimentação", color: "#f00", icon: "🍔", total: "750", count: 7 },
    { category_id: null, name: "Sem categoria", color: null, icon: null, total: 250.5, count: 3 },
  ],
});

describe("normalizeCycleSummary", () => {
  it("converte numeric em número", () => {
    expect(base.total_spent).toBe(1000.5);
    expect(base.by_category[0].total).toBe(750);
  });
});

describe("regras do Raio-X", () => {
  it("ciclo vazio só sem gasto, renda e aporte", () => {
    expect(isEmptyCycle(base)).toBe(false);
    expect(isEmptyCycle({ ...base, expense_count: 0 })).toBe(true);
    expect(isEmptyCycle({ ...base, expense_count: 0, income: 10 })).toBe(false);
  });

  it("sobra só aparece com renda importada", () => {
    expect(showLeftOver(base)).toBe(false);
    expect(showLeftOver({ ...base, income: 3000 })).toBe(true);
  });

  it("compara com o ciclo anterior só quando há base", () => {
    expect(spendingChange(base)).toBe(200.5);
    expect(spendingChange({ ...base, previous_total_spent: 0 })).toBeNull();
  });

  it("comprometimento = parcelas de 3 ciclos ÷ renda de 3 ciclos", () => {
    expect(commitmentPercent(base)).toBeNull();
    expect(
      commitmentPercent({ ...base, installments_next_3_cycles: 900, average_income_3_cycles: 3000 }),
    ).toBe(10);
    expect(commitmentPercent({ ...base, installments_next_3_cycles: 900 })).toBeNull();
  });

  it("aviso de fatura", () => {
    expect(cardBillNotice(base)).toBe("maybe");
    expect(cardBillNotice({ ...base, has_card_account: true })).toBe("missing");
    expect(cardBillNotice({ ...base, has_card_account: true, has_card_expenses: true })).toBeNull();
    expect(cardBillNotice({ ...base, expense_count: 0 })).toBeNull();
  });

  it("fatias das categorias somam o gasto bruto", () => {
    const shares = categoryShares(base);
    expect(shares.map((c) => c.share)).toEqual([75, 25]);
  });
});

describe("navegação entre ciclos", () => {
  it("ciclo do dia 10: anterior pela véspera do início, próximo pelo fim", () => {
    const ciclo = { start_date: "2026-03-10", end_date: "2026-04-10" };
    expect(neighborCycles(ciclo, "2026-12-05")).toEqual({ previous: "2026-03-09", next: "2026-04-10" });
    expect(lastDayOfCycle(ciclo)).toBe("2026-04-09");
  });

  it("rotula o ciclo pelo mês ou pelas pontas", () => {
    expect(cycleLabel({ start_date: "2026-11-01", end_date: "2026-12-01" }, "2026-12-05")).toBe("novembro");
    expect(cycleLabel({ start_date: "2025-11-01", end_date: "2025-12-01" }, "2026-12-05")).toBe("novembro de 2025");
    expect(cycleLabel({ start_date: "2026-03-10", end_date: "2026-04-10" }, "2026-12-05")).toBe("10 mar a 9 abr");
    expect(cycleLabel({ start_date: "2025-12-10", end_date: "2026-01-10" }, "2026-12-05")).toBe("10 dez a 9 jan de 2026");
  });

  it("virada de ano e de mês curto", () => {
    expect(neighborCycles({ start_date: "2026-01-01", end_date: "2026-02-01" }, "2026-12-05").previous).toBe("2025-12-31");
    expect(lastDayOfCycle({ end_date: "2028-03-01" })).toBe("2028-02-29");
  });

  it("não oferece ciclo que ainda não começou", () => {
    expect(neighborCycles({ start_date: "2026-12-01", end_date: "2027-01-01" }, "2026-12-05").next).toBeNull();
  });
});

