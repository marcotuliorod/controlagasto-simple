import { describe, it, expect } from "vitest";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { MonthlyBudget, priceFor } from "./budget.ts";

describe("MonthlyBudget", () => {
  it("soma o custo em reais pelo preço do modelo e fecha no teto", () => {
    const budget = new MonthlyBudget({ monthlyBrl: 1, usdToBrl: 5, now: () => new Date("2026-12-10") });
    // 1M entrada + 100k saída no flash-lite = 0,25 + 0,15 = US$ 0,40 = R$ 2,00
    budget.record("gemini-3.1-flash-lite", 1_000_000, 100_000);
    expect(budget.spentBrl()).toBeCloseTo(2);
    expect(budget.hasRoom()).toBe(false);
  });

  it("zera na virada do mês", () => {
    let now = new Date("2026-12-31T23:00:00Z");
    const budget = new MonthlyBudget({ monthlyBrl: 1, usdToBrl: 5, now: () => now });
    budget.record("gemini-3.1-flash-lite", 1_000_000, 0);
    expect(budget.hasRoom()).toBe(false);
    now = new Date("2027-01-01T00:10:00Z");
    expect(budget.hasRoom()).toBe(true);
    expect(budget.spentBrl()).toBe(0);
  });

  it("guarda o total no arquivo e retoma depois de reiniciar", () => {
    const file = join(mkdtempSync(join(tmpdir(), "budget-")), "sub", "budget.json");
    const now = () => new Date("2026-12-10");
    new MonthlyBudget({ monthlyBrl: 20, usdToBrl: 5, file, now }).record(
      "gemini-3.1-flash-lite",
      1_000_000,
      0,
    );
    expect(JSON.parse(readFileSync(file, "utf8")).month).toBe("2026-12");
    expect(new MonthlyBudget({ monthlyBrl: 20, usdToBrl: 5, file, now }).spentBrl()).toBeCloseTo(1.25);
  });

  it("modelo desconhecido usa o preço mais caro", () => {
    expect(priceFor("modelo-novo")).toEqual(priceFor("gemini-3.5-flash"));
  });
});
