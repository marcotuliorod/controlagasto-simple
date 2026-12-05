/**
 * Teto de gasto mensal com IA, em reais.
 *
 * Por que existe: o Google só manda alerta de orçamento, não corta o uso. Com
 * o plano pago, um bug ou abuso podia gerar conta sem limite. Aqui o serviço
 * soma o custo estimado de cada chamada (tokens × preço do modelo) e, passado
 * o teto do mês, recusa novas chamadas com `quota_exceeded` — a mensagem ao
 * usuário é a neutra de "indisponível" e os insights caem no texto local.
 *
 * O mês é o do calendário em UTC, como a fatura do provedor. O total fica num
 * arquivo (AI_BUDGET_FILE) para sobreviver a restart do container; sem
 * arquivo, vale só em memória.
 */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";

/** Preço em US$ por 1M de tokens (entrada, saída). Conferido em 05/12/2026. */
export const MODEL_PRICES_USD: Record<string, { input: number; output: number }> = {
  "gemini-3.1-flash-lite": { input: 0.25, output: 1.5 },
  "gemini-3.5-flash-lite": { input: 0.3, output: 2.5 },
  // Preço do Flash dobra em 01/01/2027; já usa o novo para o teto não estourar.
  "gemini-3.5-flash": { input: 1.5, output: 7.5 },
  "gemini-3.6-flash": { input: 1.5, output: 7.5 },
  "gemini-3.8-flash": { input: 1.5, output: 7.5 },
};

/** Modelo fora da tabela: assume o mais caro conhecido, para errar do lado seguro. */
const UNKNOWN_MODEL_PRICE = { input: 1.5, output: 7.5 };

export function priceFor(model: string) {
  return MODEL_PRICES_USD[model] ?? UNKNOWN_MODEL_PRICE;
}

export interface BudgetOptions {
  monthlyBrl: number;
  usdToBrl: number;
  file?: string;
  now?: () => Date;
}

interface State {
  month: string;
  spentBrl: number;
}

function monthOf(date: Date) {
  return date.toISOString().slice(0, 7);
}

export class MonthlyBudget {
  private state: State;
  private readonly opts: Required<Omit<BudgetOptions, "file">> & { file?: string };

  constructor(options: BudgetOptions) {
    this.opts = { now: () => new Date(), ...options };
    this.state = this.load();
  }

  private load(): State {
    const month = monthOf(this.opts.now());
    if (!this.opts.file) return { month, spentBrl: 0 };
    try {
      const saved = JSON.parse(readFileSync(this.opts.file, "utf8")) as Partial<State>;
      if (saved.month === month && typeof saved.spentBrl === "number") {
        return { month, spentBrl: saved.spentBrl };
      }
    } catch {
      // Sem arquivo ainda, ou ilegível: começa do zero.
    }
    return { month, spentBrl: 0 };
  }

  private rollover() {
    const month = monthOf(this.opts.now());
    if (month !== this.state.month) this.state = { month, spentBrl: 0 };
  }

  /** true enquanto ainda há orçamento no mês. */
  hasRoom(): boolean {
    this.rollover();
    return this.state.spentBrl < this.opts.monthlyBrl;
  }

  spentBrl(): number {
    this.rollover();
    return this.state.spentBrl;
  }

  record(model: string, inputTokens = 0, outputTokens = 0) {
    this.rollover();
    const price = priceFor(model);
    const usd = (inputTokens * price.input + outputTokens * price.output) / 1_000_000;
    this.state.spentBrl += usd * this.opts.usdToBrl;
    this.persist();
  }

  private persist() {
    if (!this.opts.file) return;
    try {
      mkdirSync(dirname(this.opts.file), { recursive: true });
      writeFileSync(this.opts.file, JSON.stringify(this.state));
    } catch (error) {
      // Falha de disco não pode derrubar a resposta; o total segue em memória.
      console.warn(JSON.stringify({ event: "budget_persist_failed", error: String(error) }));
    }
  }
}
