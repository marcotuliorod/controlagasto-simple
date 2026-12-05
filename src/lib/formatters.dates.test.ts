import { describe, it, expect } from "vitest";
import { formatDateBR } from "./formatters";

// Cobertura mínima do que a revisão de coerência passou a usar nas telas.
// O PR de UX traz a suíte completa de formatters em formatters.test.ts.
describe("formatDateBR", () => {
  it("formata DATE do Postgres sem deslocar o dia pelo fuso", () => {
    expect(formatDateBR("2026-03-01")).toBe("01/03/2026");
    expect(formatDateBR("2026-12-31")).toBe("31/12/2026");
  });

  it("devolve vazio para valor ausente", () => {
    expect(formatDateBR("")).toBe("");
  });
});
