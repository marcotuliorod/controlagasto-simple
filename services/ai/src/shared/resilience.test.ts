import { describe, expect, it } from "vitest";
import { AIError } from "./errors.ts";
import { withRetry, withRetryBudget } from "./resilience.ts";

describe("withRetry", () => {
  it("re-tenta 429 com espera curta", async () => {
    let calls = 0;
    const result = await withRetry(
      async () => {
        calls++;
        if (calls < 2) throw new AIError("rate_limited", "429", { retryAfterMs: 5 });
        return "ok";
      },
      { baseDelayMs: 1 },
    );

    expect(result).toBe("ok");
    expect(calls).toBe(2);
  });

  it("desiste na hora quando o provedor pede espera longa (cota diária)", async () => {
    let calls = 0;
    const error = new AIError("rate_limited", "429", { retryAfterMs: 24 * 60 * 60 * 1000 });

    await expect(
      withRetry(
        async () => {
          calls++;
          throw error;
        },
        { baseDelayMs: 1 },
      ),
    ).rejects.toBe(error);
    expect(calls).toBe(1);
  });

  it("não re-tenta erro de configuração", async () => {
    let calls = 0;
    await expect(
      withRetry(
        async () => {
          calls++;
          throw new AIError("misconfigured", "404");
        },
        { baseDelayMs: 1 },
      ),
    ).rejects.toMatchObject({ kind: "misconfigured" });
    expect(calls).toBe(1);
  });
});

describe("withRetryBudget", () => {
  it("corta no orçamento total, mesmo com tentativas sobrando", async () => {
    let calls = 0;
    const started = Date.now();

    await expect(
      withRetryBudget({ attemptMs: 40, totalMs: 60, baseDelayMs: 1, attempts: 10 }, (signal) => {
        calls++;
        return new Promise((_, reject) =>
          signal.addEventListener("abort", () => reject(new AIError("timeout", "abortado"))),
        );
      }),
    ).rejects.toMatchObject({ kind: "timeout" });

    expect(Date.now() - started).toBeLessThan(500);
    expect(calls).toBeLessThanOrEqual(2);
  });
});
