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

describe("loadConfig: maritaca", () => {
  it("monta o adapter com modelo e reserva", () => {
    vi.stubEnv("SUPABASE_JWT_SECRET", "segredo-de-teste");
    vi.stubEnv("AI_PROVIDER", "maritaca");
    vi.stubEnv("MARITACA_API_KEY", "chave");
    vi.stubEnv("AI_MODEL", "sabiazinho-4-br-sp");
    vi.stubEnv("AI_FALLBACK_MODEL", "sabia-4-br-sp");

    expect(loadConfig().provider.name).toBe(
      "maritaca:sabiazinho-4-br-sp|reserva:maritaca:sabia-4-br-sp",
    );
  });

  it("sem chave falha no boot", () => {
    vi.stubEnv("SUPABASE_JWT_SECRET", "segredo-de-teste");
    vi.stubEnv("AI_PROVIDER", "maritaca");
    vi.stubEnv("MARITACA_API_KEY", "");
    expect(() => loadConfig()).toThrow(/MARITACA_API_KEY/);
  });

  it("MARITACA_JSON_MODE desconhecido falha no boot", () => {
    vi.stubEnv("SUPABASE_JWT_SECRET", "segredo-de-teste");
    vi.stubEnv("AI_PROVIDER", "maritaca");
    vi.stubEnv("MARITACA_API_KEY", "chave");
    vi.stubEnv("MARITACA_JSON_MODE", "xml");
    expect(() => loadConfig()).toThrow(/MARITACA_JSON_MODE/);
  });
});
