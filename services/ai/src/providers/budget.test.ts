import { describe, it, expect, vi } from "vitest";
import { withBudget } from "./budget.ts";
import { MonthlyBudget } from "../shared/budget.ts";
import type { LLMProvider } from "./types.ts";

function fakeProvider(): LLMProvider & { complete: ReturnType<typeof vi.fn> } {
  return {
    name: "gemini:gemini-3.1-flash-lite",
    supports: () => true,
    complete: vi.fn(async () => ({ text: "ok", usage: { inputTokens: 1_000_000, outputTokens: 0 } })),
  };
}

const request = { messages: [{ role: "user" as const, parts: [{ type: "text" as const, text: "x" }] }] };

describe("withBudget", () => {
  it("registra o uso e, passado o teto, recusa sem chamar o modelo", async () => {
    const inner = fakeProvider();
    const budget = new MonthlyBudget({ monthlyBrl: 1, usdToBrl: 5 });
    const provider = withBudget(inner, "gemini-3.1-flash-lite", budget);

    await provider.complete(request); // R$ 1,25
    await expect(provider.complete(request)).rejects.toMatchObject({ kind: "quota_exceeded" });
    expect(inner.complete).toHaveBeenCalledTimes(1);
  });
});
