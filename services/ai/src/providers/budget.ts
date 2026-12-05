/**
 * Embrulha um provider com o teto mensal de gasto (shared/budget.ts).
 *
 * Como o fallback, é só mais um LLMProvider: o domínio não sabe que existe.
 * Cada modelo (principal e reserva) é embrulhado com o seu nome de modelo,
 * para a conta usar o preço de quem de fato respondeu.
 */
import type { CompletionRequest, CompletionResult, LLMProvider } from "./types.ts";
import { AIError } from "../shared/errors.ts";
import type { MonthlyBudget } from "../shared/budget.ts";

export function withBudget(inner: LLMProvider, model: string, budget: MonthlyBudget): LLMProvider {
  return {
    name: inner.name,
    supports: (capability) => inner.supports(capability),

    async complete(request: CompletionRequest): Promise<CompletionResult> {
      if (!budget.hasRoom()) {
        console.warn(
          JSON.stringify({ event: "ai_budget_exhausted", spent_brl: budget.spentBrl().toFixed(2) }),
        );
        throw new AIError("quota_exceeded", "teto mensal de gasto com IA atingido");
      }
      const result = await inner.complete(request);
      budget.record(model, result.usage?.inputTokens, result.usage?.outputTokens);
      return result;
    },
  };
}
