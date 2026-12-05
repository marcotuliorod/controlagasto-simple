import { describe, it, expect } from "vitest";
import { AIError } from "./errors.ts";
import { retryAfterMsFrom429 } from "../providers/gemini.ts";

describe("AIError.fromHttpStatus", () => {
  it("trata 429 como transitório e re-tentável", () => {
    const error = AIError.fromHttpStatus(429);
    expect(error.kind).toBe("rate_limited");
    expect(error.retryable).toBe(true);
    expect(error.httpStatus).toBe(429);
  });

  it("trata 503 como sobrecarga do provedor: re-tentável, devolvido como 503", () => {
    const error = AIError.fromHttpStatus(503, "The model is overloaded");
    expect(error.kind).toBe("overloaded");
    expect(error.retryable).toBe(true);
    expect(error.httpStatus).toBe(503);
    expect(error.publicMessage).toMatch(/alta demanda/);
    // Não pode ser a mesma mensagem do 429: são causas diferentes.
    expect(error.publicMessage).not.toBe(AIError.fromHttpStatus(429).publicMessage);
  });

  it("trata os demais 5xx como transitório e re-tentável", () => {
    for (const status of [500, 502, 504]) {
      const error = AIError.fromHttpStatus(status);
      expect(error.kind).toBe("provider_error");
      expect(error.retryable).toBe(true);
    }
  });

  // Regressão: na primeira versão, 4xx caía em provider_error com
  // retryable=true, então uma chave inválida ou um modelo inexistente eram
  // re-tentados 3x sem chance nenhuma de sucesso. Descoberto testando contra
  // a API real, quando gemini-2.5-flash passou a devolver 404.
  it.each([400, 401, 403, 404])("trata %i como configuração errada, sem retry", (status) => {
    const error = AIError.fromHttpStatus(status);
    expect(error.kind).toBe("misconfigured");
    expect(error.retryable).toBe(false);
  });

  it("trata 402 como cota esgotada, sem retry", () => {
    const error = AIError.fromHttpStatus(402);
    expect(error.kind).toBe("quota_exceeded");
    expect(error.retryable).toBe(false);
  });
});

describe("mensagem pública", () => {
  it("nunca revela fornecedor, billing ou detalhe de configuração", () => {
    const detalhesVazados =
      /lovable|gemini|google|openai|anthropic|api[_ ]?key|settings|workspace|usage|cr[eé]dito/i;

    const kinds = [
      AIError.fromHttpStatus(429),
      AIError.fromHttpStatus(402, "Créditos esgotados. Adicione em Settings -> Workspace"),
      AIError.fromHttpStatus(404, "model gemini-2.5-flash no longer available"),
      AIError.fromHttpStatus(500, "GEMINI_API_KEY inválida"),
      AIError.fromHttpStatus(503, "gemini-3.5-flash is overloaded"),
      new AIError("timeout"),
      new AIError("unsupported"),
      new AIError("invalid_response"),
    ];

    for (const error of kinds) {
      expect(error.publicMessage).not.toMatch(detalhesVazados);
    }
  });

  it("mantém o detalhe técnico só em message, para o log do servidor", () => {
    const error = AIError.fromHttpStatus(404, "model gemini-2.5-flash no longer available");
    expect(error.message).toContain("gemini-2.5-flash");
    expect(error.publicMessage).not.toContain("gemini");
  });
});

describe("retryAfterMsFrom429", () => {
  it("lê o RetryInfo.retryDelay do Gemini", () => {
    const body = JSON.stringify({
      error: {
        code: 429,
        details: [{ "@type": "type.googleapis.com/google.rpc.RetryInfo", retryDelay: "37s" }],
      },
    });
    expect(retryAfterMsFrom429(body)).toBe(37_000);
  });

  it("trata cota por dia como espera de um dia, mesmo com retryDelay curto", () => {
    const body = JSON.stringify({
      error: {
        details: [
          {
            "@type": "type.googleapis.com/google.rpc.QuotaFailure",
            violations: [{ quotaId: "GenerateRequestsPerDayPerProjectPerModel-FreeTier" }],
          },
          { "@type": "type.googleapis.com/google.rpc.RetryInfo", retryDelay: "12s" },
        ],
      },
    });
    expect(retryAfterMsFrom429(body)).toBe(24 * 60 * 60 * 1000);
  });

  it("cai no header Retry-After e, sem pista, em undefined", () => {
    expect(retryAfterMsFrom429("", new Headers({ "retry-after": "3" }))).toBe(3_000);
    expect(retryAfterMsFrom429("corpo qualquer")).toBeUndefined();
  });

  it("vira rate_limited com retryAfterMs", () => {
    const error = AIError.fromHttpStatus(429, "x", 37_000);
    expect(error.kind).toBe("rate_limited");
    expect(error.retryAfterMs).toBe(37_000);
  });
});

