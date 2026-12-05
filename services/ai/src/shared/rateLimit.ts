/**
 * Limite de chamadas por usuário, em memória.
 *
 * Por que existe: o serviço é público na internet (atrás do Traefik da VPS) e
 * qualquer conta criada no app tem um JWT válido. Sem teto, uma conta só
 * consegue queimar a cota paga do modelo em minutos — é o mesmo risco que
 * motivou a regra "autentique antes de trabalho caro", um passo adiante.
 *
 * Janela fixa por chave. Em memória porque o serviço roda numa instância só;
 * se um dia escalar horizontalmente, troque por um store compartilhado.
 */
export interface RateLimitRule {
  /** Chamadas permitidas por janela. */
  limit: number;
  windowMs: number;
}

export interface RateLimitDecision {
  allowed: boolean;
  /** Segundos até a janela reabrir (só quando bloqueado). */
  retryAfterSeconds: number;
}

/** Teto de chaves guardadas, para o próprio limitador não virar vetor de memória. */
const MAX_KEYS = 10_000;

export class RateLimiter {
  private readonly hits = new Map<string, { count: number; resetAt: number }>();

  private readonly rule: RateLimitRule;
  private readonly now: () => number;

  constructor(rule: RateLimitRule, now: () => number = Date.now) {
    this.rule = rule;
    this.now = now;
  }

  check(key: string): RateLimitDecision {
    const now = this.now();
    let entry = this.hits.get(key);

    if (!entry || entry.resetAt <= now) {
      if (this.hits.size >= MAX_KEYS) this.evictExpired(now);
      entry = { count: 0, resetAt: now + this.rule.windowMs };
      this.hits.set(key, entry);
    }

    if (entry.count >= this.rule.limit) {
      return { allowed: false, retryAfterSeconds: Math.ceil((entry.resetAt - now) / 1000) };
    }

    entry.count += 1;
    return { allowed: true, retryAfterSeconds: 0 };
  }

  private evictExpired(now: number) {
    for (const [key, entry] of this.hits) {
      if (entry.resetAt <= now) this.hits.delete(key);
    }
    // Ainda cheio (ataque com muitas contas): descarta as mais antigas.
    while (this.hits.size >= MAX_KEYS) {
      const oldest = this.hits.keys().next().value;
      if (oldest === undefined) break;
      this.hits.delete(oldest);
    }
  }
}

const HOUR = 60 * 60 * 1000;

/**
 * Tetos por rota. Folgados para uso real (uma pessoa importa poucos extratos
 * por mês e conversa algumas dezenas de vezes por dia), apertados para abuso.
 */
export const DEFAULT_RATE_LIMITS = {
  statement: { limit: 20, windowMs: HOUR },
  insights: { limit: 30, windowMs: HOUR },
  chat: { limit: 60, windowMs: HOUR },
} satisfies Record<string, RateLimitRule>;

export type RateLimitedRoute = keyof typeof DEFAULT_RATE_LIMITS;
