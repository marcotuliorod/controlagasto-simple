/**
 * Cache em memória com validade, para respostas de IA que se repetem.
 *
 * Feito para os insights: o Dashboard pede insights a cada carregamento, mas
 * com os mesmos números do mês a resposta não muda. Sem cache, cada F5 virava
 * uma chamada ao modelo — e no plano gratuito do Gemini isso é o que esgota a
 * cota e devolve 429 para todo mundo.
 *
 * Em memória de propósito: o serviço roda numa instância só, e perder o cache
 * num restart custa no máximo uma chamada por usuário.
 */
export class TTLCache<V> {
  private readonly entries = new Map<string, { value: V; expiresAt: number }>();

  // Campos declarados à mão, sem "parameter properties" (`private readonly`
  // no construtor): o Node 24 roda o TypeScript só removendo os tipos, e essa
  // sintaxe gera código. Com ela o container não subia em produção.
  private readonly maxEntries: number;
  private readonly now: () => number;

  constructor(maxEntries: number, now: () => number = Date.now) {
    this.maxEntries = maxEntries;
    this.now = now;
  }

  get(key: string): V | undefined {
    const entry = this.entries.get(key);
    if (!entry) return undefined;
    if (entry.expiresAt <= this.now()) {
      this.entries.delete(key);
      return undefined;
    }
    return entry.value;
  }

  set(key: string, value: V, ttlMs: number): void {
    this.entries.delete(key);
    // Map preserva ordem de inserção: o primeiro é o mais antigo.
    while (this.entries.size >= this.maxEntries) {
      const oldest = this.entries.keys().next().value;
      if (oldest === undefined) break;
      this.entries.delete(oldest);
    }
    this.entries.set(key, { value, expiresAt: this.now() + ttlMs });
  }

  get size(): number {
    return this.entries.size;
  }
}
