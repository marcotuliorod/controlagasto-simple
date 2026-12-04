/**
 * Modelo reserva: tenta o provider principal e, se ele falhar por falta de
 * capacidade, repete a mesma requisição no reserva.
 *
 * Existe por causa do chat em produção (set/2026): o modelo principal
 * respondia 429/503 com a cota da conta longe de estourar — capacidade do
 * modelo, não limite nosso. Insistir no mesmo modelo (o retry do domínio)
 * só multiplicava as requisições contra um modelo já sobrecarregado.
 *
 * É só mais um LLMProvider, então o domínio não sabe que ele existe:
 * `config.ts` decide se embrulha o principal, a partir de AI_FALLBACK_MODEL.
 */
import type { CompletionRequest, CompletionResult, LLMProvider } from "./types.ts";
import { AIError, type AIErrorKind } from "../shared/errors.ts";

/**
 * Erros em que outro modelo tem chance real de responder.
 *
 * Fora da lista, de propósito:
 * - timeout: o signal da requisição já foi abortado, o reserva cairia na hora;
 * - misconfigured / quota_exceeded: problema de chave ou de conta, que o
 *   reserva (mesma chave) herdaria — e mascararia um erro que o operador
 *   precisa ver;
 * - invalid_response / unsupported: dependem do pedido, não da capacidade.
 */
const FALLBACK_ON: ReadonlySet<AIErrorKind> = new Set([
  "rate_limited",
  "overloaded",
  "provider_error",
]);

export function createFallbackProvider(primary: LLMProvider, reserve: LLMProvider): LLMProvider {
  return {
    name: `${primary.name}|reserva:${reserve.name}`,

    // Só promete o que os dois entregam: o domínio monta o pedido uma vez,
    // antes de saber qual dos dois vai responder.
    supports: (capability) => primary.supports(capability) && reserve.supports(capability),

    async complete(request: CompletionRequest): Promise<CompletionResult> {
      try {
        return await primary.complete(request);
      } catch (error) {
        if (!(error instanceof AIError) || !FALLBACK_ON.has(error.kind)) throw error;
        if (request.signal?.aborted) throw error;

        console.warn(
          JSON.stringify({
            event: "ai_fallback",
            from: primary.name,
            to: reserve.name,
            kind: error.kind,
          }),
        );
        return reserve.complete(request);
      }
    },
  };
}
