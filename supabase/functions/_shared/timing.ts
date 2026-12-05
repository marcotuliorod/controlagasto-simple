/**
 * Medição de latência das edge functions.
 *
 * Cada chamada termina com UMA linha JSON no log (`"evt":"perf"`), lida pela
 * revisão semanal de arquitetura com `query_logs` (orçamentos em
 * docs/perf/README.md). O plano Free do Supabase guarda log por 1 dia, por
 * isso a linha é autocontida: nada de juntar várias linhas depois.
 *
 * Privacidade: a linha leva só números, booleanos e rótulos curtos de um
 * vocabulário fixo (`[a-z0-9_-]`, até 32 caracteres). Nunca id de usuário,
 * nome de arquivo, descrição de transação ou texto da IA — `tag()` descarta o
 * que não couber nessa forma em vez de gravar.
 */

type Primitive = number | boolean | string;

export interface PerfTimer {
  /** Mede uma etapa; etapas com o mesmo nome somam. Grava `<nome>_ms`. */
  step<T>(name: string, fn: () => Promise<T> | T): Promise<T>;
  /** Contagem ou medida numérica (linhas, bytes). */
  count(key: string, value: number): void;
  /** Rótulo de vocabulário fixo (caminho, formato) ou booleano. */
  tag(key: string, value: string | boolean): void;
  /** Fecha a medição e escreve a linha. Chamado por `withTiming`. */
  end(status: number): Record<string, Primitive>;
}

const KEY = /^[a-z][a-z0-9_]{0,31}$/;
const LABEL = /^[a-z0-9_-]{1,32}$/;

export function startTimer(fn: string, now: () => number = () => performance.now()): PerfTimer {
  const t0 = now();
  const fields: Record<string, Primitive> = {};
  let ended = false;

  const put = (key: string, value: Primitive) => {
    if (KEY.test(key)) fields[key] = value;
  };

  return {
    async step(name, run) {
      const s = now();
      try {
        return await run();
      } finally {
        const k = `${name}_ms`;
        const prev = typeof fields[k] === "number" ? (fields[k] as number) : 0;
        put(k, prev + Math.round(now() - s));
      }
    },
    count(key, value) {
      if (Number.isFinite(value)) put(key, Math.round(value));
    },
    tag(key, value) {
      if (typeof value === "boolean") put(key, value);
      else if (LABEL.test(value)) put(key, value);
    },
    end(status) {
      const line: Record<string, Primitive> = {
        evt: "perf",
        fn,
        status,
        total_ms: Math.round(now() - t0),
        ...fields,
      };
      if (!ended) {
        ended = true;
        console.log(JSON.stringify(line));
      }
      return line;
    },
  };
}

/**
 * Envolve o handler do `serve()`: mede do começo ao fim e grava a linha com o
 * status da resposta. OPTIONS (preflight de CORS) não é medido.
 */
export function withTiming(
  fn: string,
  handler: (req: Request, perf: PerfTimer) => Promise<Response>,
): (req: Request) => Promise<Response> {
  return async (req) => {
    if (req.method === "OPTIONS") return handler(req, startTimer(fn));
    const perf = startTimer(fn);
    try {
      const res = await handler(req, perf);
      perf.end(res.status);
      return res;
    } catch (error) {
      perf.end(500);
      throw error;
    }
  };
}
