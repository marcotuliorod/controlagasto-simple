import { describe, it, expect, afterEach, vi } from "vitest";
import { loadConfig } from "./config.ts";

afterEach(() => vi.unstubAllEnvs());

function stubBaseEnv() {
  vi.stubEnv("SUPABASE_JWT_SECRET", "segredo-de-teste");
  vi.stubEnv("GEMINI_API_KEY", "chave-de-teste");
  vi.stubEnv("AI_MODEL", "modelo-principal");
}

describe("loadConfig: modelo reserva", () => {
  it("sem AI_FALLBACK_MODEL, usa só o modelo principal", () => {
    stubBaseEnv();
    vi.stubEnv("AI_FALLBACK_MODEL", "");

    expect(loadConfig().provider.name).toBe("gemini:modelo-principal");
  });

  it("com AI_FALLBACK_MODEL, embrulha o principal com o reserva", () => {
    stubBaseEnv();
    vi.stubEnv("AI_FALLBACK_MODEL", " modelo-reserva ");

    expect(loadConfig().provider.name).toBe(
      "gemini:modelo-principal|reserva:gemini:modelo-reserva",
    );
  });
});

describe("loadConfig: teto mensal", () => {
  it("valor inválido falha no boot", () => {
    stubBaseEnv();
    vi.stubEnv("AI_MONTHLY_BUDGET_BRL", "vinte");
    expect(() => loadConfig()).toThrow(/AI_MONTHLY_BUDGET_BRL/);
  });

  it("com teto, o nome do provider não muda", () => {
    stubBaseEnv();
    vi.stubEnv("AI_FALLBACK_MODEL", "");
    vi.stubEnv("AI_MONTHLY_BUDGET_BRL", "20");
    expect(loadConfig().provider.name).toBe("gemini:modelo-principal");
  });
});
