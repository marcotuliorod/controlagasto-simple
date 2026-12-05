/**
 * Adapter Maritaca (modelos Sabiá), pela API compatível com OpenAI.
 *
 * Por que existe: alternativa ao Gemini com processamento no Brasil (sufixo
 * `-br-sp` no modelo) e termos que dizem que o conteúdo da API não treina
 * modelo e é descartado após a resposta. Ver a avaliação de 05/12/2026 em
 * docs/LGPD-IA.md.
 *
 * Limites em relação ao Gemini:
 *  - Não lê PDF nem imagem: `supports("document")` é false. O import só manda
 *    documento quando o PDF não tem camada de texto (escaneado); com este
 *    adapter esse caso vira "tipo de arquivo não suportado".
 *  - Saída estruturada: usa `response_format: json_schema` (padrão OpenAI) e
 *    repete o schema no system, porque os prompts deste serviço contam com o
 *    schema para descrever o formato. `MARITACA_JSON_MODE=prompt` desliga o
 *    `response_format`, se a API recusar o campo.
 *  - `reasoning` é ignorado: os modelos Sabiá sem "thinking" não têm o
 *    conceito, e o "-thinking" não é usado aqui.
 */
import type {
  Capability,
  CompletionRequest,
  CompletionResult,
  LLMProvider,
  Message,
} from "./types.ts";
import { AIError } from "../shared/errors.ts";

const DEFAULT_ENDPOINT = "https://chat.maritaca.ai/api";
const DEFAULT_MODEL = "sabiazinho-4";

export type MaritacaJsonMode = "json_schema" | "prompt";

export interface MaritacaConfig {
  apiKey: string;
  model?: string;
  endpoint?: string;
  jsonMode?: MaritacaJsonMode;
}

interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

interface ChatResponse {
  choices?: Array<{
    message?: { content?: string | null };
    finish_reason?: string;
  }>;
  usage?: { prompt_tokens?: number; completion_tokens?: number };
}

function toChatMessage(message: Message): ChatMessage {
  const text = message.parts
    .map((part) => {
      if (part.type !== "text") {
        // O domínio checa supports() antes; chegar aqui é bug de quem chamou.
        throw new AIError("unsupported", `maritaca não aceita parte do tipo ${part.type}`);
      }
      return part.text;
    })
    .join("\n\n");
  return { role: message.role, content: text };
}

function schemaInstruction(schema: Record<string, unknown>): string {
  return (
    "Responda somente com um objeto JSON válido, sem texto antes ou depois e sem " +
    "bloco de código, que siga exatamente este JSON Schema:\n" +
    JSON.stringify(schema)
  );
}

/** Tira cerca de ```json ... ``` se o modelo insistir em mandar. */
export function stripFence(text: string): string {
  const fenced = /^\s*```(?:json)?\s*([\s\S]*?)\s*```\s*$/.exec(text);
  return (fenced?.[1] ?? text).trim();
}

export function createMaritacaProvider(config: MaritacaConfig): LLMProvider {
  const model = config.model ?? DEFAULT_MODEL;
  const endpoint = (config.endpoint ?? DEFAULT_ENDPOINT).replace(/\/+$/, "");
  const jsonMode = config.jsonMode ?? "json_schema";

  return {
    name: `maritaca:${model}`,

    supports(capability: Capability): boolean {
      return capability === "structuredOutput";
    },

    async complete(request: CompletionRequest): Promise<CompletionResult> {
      const system = [request.system, request.schema && schemaInstruction(request.schema)]
        .filter(Boolean)
        .join("\n\n");

      const messages: ChatMessage[] = [
        ...(system ? [{ role: "system" as const, content: system }] : []),
        ...request.messages.map(toChatMessage),
      ];

      const body: Record<string, unknown> = { model, messages };
      if (request.temperature !== undefined) body["temperature"] = request.temperature;
      if (request.maxOutputTokens !== undefined) body["max_tokens"] = request.maxOutputTokens;
      if (request.schema && jsonMode === "json_schema") {
        body["response_format"] = {
          type: "json_schema",
          json_schema: { name: "resposta", schema: request.schema },
        };
      }

      let response: Response;
      try {
        response = await fetch(`${endpoint}/chat/completions`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${config.apiKey}`,
          },
          body: JSON.stringify(body),
          signal: request.signal,
        });
      } catch (error) {
        if (request.signal?.aborted) throw new AIError("timeout", "request abortado", { cause: error });
        throw new AIError("provider_error", "falha de rede ao chamar o provedor", { cause: error });
      }

      if (!response.ok) {
        // Corpo do erro só no log do servidor.
        const detail = await response.text().catch(() => "");
        const retryAfter = response.headers.get("retry-after");
        throw AIError.fromHttpStatus(
          response.status,
          detail.slice(0, 500),
          response.status === 429 && retryAfter && /^\d+$/.test(retryAfter.trim())
            ? Number(retryAfter.trim()) * 1000
            : undefined,
        );
      }

      const data = (await response.json()) as ChatResponse;
      const choice = data.choices?.[0];
      const text = choice?.message?.content ?? "";

      if (!text) throw new AIError("invalid_response", "resposta sem conteúdo textual");
      if (choice?.finish_reason === "length") {
        throw new AIError("invalid_response", "resposta truncada por max_tokens");
      }

      const result: CompletionResult = {
        text,
        usage: {
          ...(data.usage?.prompt_tokens !== undefined && { inputTokens: data.usage.prompt_tokens }),
          ...(data.usage?.completion_tokens !== undefined && {
            outputTokens: data.usage.completion_tokens,
          }),
        },
      };

      if (request.schema) {
        try {
          result.parsed = JSON.parse(stripFence(text));
        } catch (error) {
          throw new AIError("invalid_response", "JSON inválido na resposta", { cause: error });
        }
      }

      return result;
    },
  };
}
