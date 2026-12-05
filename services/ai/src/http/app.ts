/**
 * Rotas HTTP do serviço de IA.
 *
 * Separado de server.ts para poder ser testado sem abrir socket.
 */
import { Hono } from "hono";
import { cors } from "hono/cors";
import { bodyLimit } from "hono/body-limit";
import { secureHeaders } from "hono/secure-headers";
import { z } from "zod";
import type { Config } from "../config.ts";
import { AIError } from "../shared/errors.ts";
import { authenticate, UnauthorizedError } from "./auth.ts";
import { createTransactionClassification } from "../domain/TransactionClassification.ts";
import { createFinancialInsights } from "../domain/FinancialInsights.ts";
import { createFinancialAssistant } from "../domain/FinancialAssistant.ts";
import type { InsightsResult } from "../domain/FinancialInsights.ts";
import { TTLCache } from "../shared/ttlCache.ts";
import {
  DEFAULT_RATE_LIMITS,
  RateLimiter,
  type RateLimitedRoute,
  type RateLimitRule,
} from "../shared/rateLimit.ts";

/** 10MB em base64 ≈ 7.5MB de arquivo — teto do PDF de extrato aceito. */
const MAX_BASE64_LENGTH = 10 * 1024 * 1024;
/** Extrato em texto puro: generoso, mas evita prompt sem limite. */
const MAX_TEXT_LENGTH = 500_000;
/**
 * Teto do corpo HTTP, checado ANTES do JSON.parse. O zod só limita depois de
 * o corpo inteiro estar em memória; sem isto, um JWT válido bastava para
 * mandar centenas de MB. Folga sobre o maior payload legítimo (PDF base64).
 */
const MAX_BODY_BYTES = MAX_BASE64_LENGTH + 1024 * 1024;
/** Mesmo teto que chat-assistant aplica antes de chamar o serviço. */
const MAX_QUESTION_LENGTH = 4_000;
const MAX_HISTORY_ITEMS = 20;
const MAX_LIST_ITEMS = 100;
const shortText = z.string().max(200);

/** Aceita o PDF ou o texto já extraído localmente (caminho da Fase 4). */
const statementSchema = z.union([
  z.object({
    mimeType: z.string().min(1),
    data: z.string().min(1).max(MAX_BASE64_LENGTH),
  }),
  z.object({ text: z.string().min(1).max(MAX_TEXT_LENGTH) }),
]);

const insightsSchema = z.object({
  currentMonth: shortText.min(1),
  currentTotal: z.number(),
  previousTotal: z.number(),
  monthVariation: z.number(),
  monthlyGoal: z.number(),
  goalProgress: z.number(),
  totalExpenses: z.number(),
  topCategories: z
    .array(z.object({ name: shortText, icon: shortText.optional(), total: z.number() }))
    .max(MAX_LIST_ITEMS)
    .default([]),
  categoryGoals: z
    .array(z.object({ category: shortText, spent: z.number(), limit: z.number() }))
    .max(MAX_LIST_ITEMS)
    .default([]),
});

const chatSchema = z.object({
  question: z.string().min(1).max(MAX_QUESTION_LENGTH),
  userName: shortText.optional(),
  history: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string().max(MAX_QUESTION_LENGTH * 2),
      }),
    )
    .max(MAX_HISTORY_ITEMS)
    .optional(),
  context: z.object({
    totalSpent: z.number(),
    monthlyGoal: z.number(),
    percentageUsed: z.number(),
    topCategories: z
      .array(z.object({ name: shortText, amount: z.number(), percentage: z.number() }))
      .max(MAX_LIST_ITEMS)
      .default([]),
    healthScore: z
      .object({
        score: z.number(),
        budgetAdherence: z.number(),
        quizPerformance: z.number(),
        consistency: z.number(),
        savings: z.number(),
      })
      .optional(),
    recentExpenses: z
      .array(
        z.object({
          merchant: shortText.nullable(),
          amount: z.number(),
          category: shortText.nullable(),
        }),
      )
      .max(MAX_LIST_ITEMS)
      .default([]),
  }),
});

/**
 * Insights com os mesmos números do mês dão a mesma resposta: guarda por 6 h.
 * O fallback local fica só 2 min — o suficiente para não martelar um modelo
 * que acabou de responder 429, curto o bastante para a IA voltar logo.
 */
const INSIGHTS_CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const INSIGHTS_FALLBACK_TTL_MS = 2 * 60 * 1000;
const INSIGHTS_CACHE_MAX_ENTRIES = 1_000;

/** Aceita tanto base64 puro quanto data URL, que é o formato que o app envia hoje. */
function stripDataUrlPrefix(data: string): string {
  const match = /^data:[^;]+;base64,(.*)$/s.exec(data);
  return match?.[1] ?? data;
}

export interface AppOptions {
  /** Substitui os tetos por rota (testes). */
  rateLimits?: Partial<Record<RateLimitedRoute, RateLimitRule>>;
}

class RateLimitedError extends Error {
  readonly retryAfterSeconds: number;

  constructor(retryAfterSeconds: number) {
    super("rate limited");
    this.retryAfterSeconds = retryAfterSeconds;
    this.name = "RateLimitedError";
  }
}

export function createApp(config: Config, options: AppOptions = {}) {
  const app = new Hono();
  const transactions = createTransactionClassification(config.provider);
  const insights = createFinancialInsights(config.provider);
  const assistant = createFinancialAssistant(config.provider);
  const insightsCache = new TTLCache<InsightsResult>(INSIGHTS_CACHE_MAX_ENTRIES);
  const limiters = Object.fromEntries(
    (Object.keys(DEFAULT_RATE_LIMITS) as RateLimitedRoute[]).map((route) => [
      route,
      new RateLimiter(options.rateLimits?.[route] ?? DEFAULT_RATE_LIMITS[route]),
    ]),
  ) as Record<RateLimitedRoute, RateLimiter>;

  /** Autentica e consome uma chamada da cota do usuário naquela rota. */
  const authorize = async (route: RateLimitedRoute, header: string | undefined) => {
    const user = await authenticate(header, config.jwtKeys);
    const decision = limiters[route].check(user.id);
    if (!decision.allowed) {
      console.warn(JSON.stringify({ event: "rate_limited", route, userId: user.id }));
      throw new RateLimitedError(decision.retryAfterSeconds);
    }
    return user;
  };

  // API JSON: nenhuma página é servida, então CSP fechada e sem frame.
  app.use(
    "*",
    secureHeaders({
      contentSecurityPolicy: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] },
      crossOriginResourcePolicy: "same-site",
    }),
  );

  app.use(
    "*",
    cors({
      origin: config.allowedOrigins,
      allowHeaders: ["Content-Type", "Authorization"],
      allowMethods: ["POST", "OPTIONS"],
    }),
  );

  app.use(
    "/v1/*",
    bodyLimit({
      maxSize: MAX_BODY_BYTES,
      onError: (c) => c.json({ error: "Arquivo grande demais." }, 413),
    }),
  );

  // Sem auth: usado por health check de orquestrador. Não expõe nada sensível.
  app.get("/health", (c) => c.json({ status: "ok", provider: config.provider.name }));

  app.post("/v1/statement", async (c) => {
    const user = await authorize("statement", c.req.header("Authorization"));

    const parsed = statementSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json({ error: "Requisição inválida." }, 400);

    const result =
      "text" in parsed.data
        ? await transactions.fromText(parsed.data.text, c.req.raw.signal)
        : await transactions.fromDocument(
            { mimeType: parsed.data.mimeType, data: stripDataUrlPrefix(parsed.data.data) },
            c.req.raw.signal,
          );

    console.info(
      JSON.stringify({
        event: "statement_extracted",
        userId: user.id,
        mode: "text" in parsed.data ? "text" : "document",
        extracted: result.transactions.length,
        discarded: result.discarded,
        // Registro de auditoria LGPD: o que foi removido antes de sair daqui.
        redacted: result.redacted,
      }),
    );

    return c.json(result);
  });

  app.post("/v1/insights", async (c) => {
    const user = await authorize("insights", c.req.header("Authorization"));

    const parsed = insightsSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json({ error: "Requisição inválida." }, 400);

    // Chave por usuário + contexto completo: mudou qualquer número, é outra
    // entrada. O zod já normalizou o objeto, então a serialização é estável.
    const cacheKey = `${user.id}:${JSON.stringify(parsed.data)}`;
    const cached = insightsCache.get(cacheKey);
    if (cached) {
      console.info(
        JSON.stringify({ event: "insights_cache_hit", userId: user.id, fallback: cached.fallback }),
      );
      return c.json(cached);
    }

    const result = await insights.generate(parsed.data, c.req.raw.signal);
    insightsCache.set(
      cacheKey,
      result,
      result.fallback ? INSIGHTS_FALLBACK_TTL_MS : INSIGHTS_CACHE_TTL_MS,
    );

    console.info(
      JSON.stringify({ event: "insights_generated", userId: user.id, fallback: result.fallback }),
    );

    return c.json(result);
  });

  app.post("/v1/chat", async (c) => {
    const user = await authorize("chat", c.req.header("Authorization"));

    const parsed = chatSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json({ error: "Requisição inválida." }, 400);

    const reply = await assistant.ask({
      question: parsed.data.question,
      context: parsed.data.context,
      ...(parsed.data.history && { history: parsed.data.history }),
      ...(parsed.data.userName && { userName: parsed.data.userName }),
      signal: c.req.raw.signal,
    });

    console.info(JSON.stringify({ event: "chat_replied", userId: user.id }));

    return c.json(reply);
  });

  app.onError((error, c) => {
    if (error instanceof UnauthorizedError) {
      // Detalhe fica no log; o cliente recebe só "não autorizado".
      console.warn(JSON.stringify({ event: "unauthorized", detail: error.message }));
      return c.json({ error: "Não autorizado." }, 401);
    }

    if (error instanceof RateLimitedError) {
      c.header("Retry-After", String(error.retryAfterSeconds));
      return c.json({ error: "Muitas solicitações em pouco tempo. Tente de novo mais tarde." }, 429);
    }

    if (error instanceof AIError) {
      console.error(
        JSON.stringify({ event: "ai_error", kind: error.kind, detail: error.message }),
      );
      // publicMessage nunca cita fornecedor nem billing.
      return c.json({ error: error.publicMessage }, error.httpStatus as 429 | 502 | 503 | 504 | 415);
    }

    console.error(JSON.stringify({ event: "unhandled_error", detail: String(error) }));
    return c.json({ error: "Erro interno." }, 500);
  });

  return app;
}
