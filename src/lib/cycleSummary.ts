/**
 * Leitura do resumo do ciclo (`get_cycle_summary`) com as regras do parecer
 * financeiro (https://claude.ai/artifact/KVDYUvsTeGKpNyYJ5nPVYr). O banco
 * entrega os números; aqui fica o que a tela mostra ou esconde.
 */

export interface CycleCategory {
  category_id: string | null;
  name: string;
  color: string | null;
  icon: string | null;
  total: number;
  count: number;
}

export interface CycleSummary {
  start_date: string;
  /** Conta filtrada no Raio-X; null é todas. */
  account_id: string | null;
  end_date: string;
  total_spent: number;
  expense_count: number;
  previous_total_spent: number;
  income: number;
  invested: number;
  left_over: number;
  installments_ahead: number;
  installments_next_3_cycles: number;
  average_income_3_cycles: number;
  income_cycles: number;
  has_card_account: boolean;
  has_card_expenses: boolean;
  by_category: CycleCategory[];
}

/** O jsonb chega com numeric como número ou string; normaliza tudo. */
export function normalizeCycleSummary(raw: Record<string, unknown>): CycleSummary {
  const n = (v: unknown) => Number(v ?? 0) || 0;
  const categories = Array.isArray(raw.by_category) ? raw.by_category : [];
  return {
    start_date: String(raw.start_date),
    account_id: (raw.account_id as string) ?? null,
    end_date: String(raw.end_date),
    total_spent: n(raw.total_spent),
    expense_count: n(raw.expense_count),
    previous_total_spent: n(raw.previous_total_spent),
    income: n(raw.income),
    invested: n(raw.invested),
    left_over: n(raw.left_over),
    installments_ahead: n(raw.installments_ahead),
    installments_next_3_cycles: n(raw.installments_next_3_cycles),
    average_income_3_cycles: n(raw.average_income_3_cycles),
    income_cycles: n(raw.income_cycles),
    has_card_account: raw.has_card_account === true,
    has_card_expenses: raw.has_card_expenses === true,
    by_category: categories.map((c: Record<string, unknown>) => ({
      category_id: (c.category_id as string) ?? null,
      name: String(c.name ?? "Sem categoria"),
      color: (c.color as string) ?? null,
      icon: (c.icon as string) ?? null,
      total: n(c.total),
      count: n(c.count),
    })),
  };
}

/** Nada importado no ciclo: a tela vira o convite para importar. */
export function isEmptyCycle(s: CycleSummary): boolean {
  return s.expense_count === 0 && s.income === 0 && s.invested === 0;
}

/** "Sobrou" só faz sentido quando a renda do ciclo foi importada. */
export function showLeftOver(s: CycleSummary): boolean {
  return s.income > 0;
}

/** Diferença para o ciclo anterior; null quando não há base de comparação. */
export function spendingChange(s: CycleSummary): number | null {
  if (s.previous_total_spent <= 0) return null;
  return Math.round((s.total_spent - s.previous_total_spent) * 100) / 100;
}

/**
 * Fatia da renda que as parcelas já assumidas levam nos próximos 3 ciclos:
 * parcelas desses ciclos ÷ (renda média por ciclo × 3). Em porcentagem
 * inteira; null sem renda ou sem parcela.
 */
export function commitmentPercent(s: CycleSummary): number | null {
  if (s.average_income_3_cycles <= 0 || s.installments_next_3_cycles <= 0) return null;
  return Math.round((s.installments_next_3_cycles / (s.average_income_3_cycles * 3)) * 100);
}

export type CardBillNotice = "missing" | "maybe" | null;

/**
 * O app não grava pagamento de fatura, então o sinal é indireto:
 * - "missing": a pessoa tem cartão, mas nenhum gasto dele caiu neste ciclo;
 * - "maybe": nenhum cartão cadastrado, só gasto de conta;
 * - null: a fatura está lá, ou o ciclo ainda não tem gasto.
 */
export function cardBillNotice(s: CycleSummary): CardBillNotice {
  if (s.expense_count === 0 || s.has_card_expenses) return null;
  return s.has_card_account ? "missing" : "maybe";
}

/** Fatia de cada categoria no gasto bruto do ciclo, para as barras. */
export function categoryShares(s: CycleSummary): Array<CycleCategory & { share: number }> {
  const gross = s.by_category.reduce((sum, c) => sum + c.total, 0);
  if (gross <= 0) return [];
  return s.by_category.map((c) => ({ ...c, share: Math.round((c.total / gross) * 100) }));
}

/** Dia anterior a uma data `YYYY-MM-DD`, sem passar por fuso. */
function dayBefore(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d - 1)).toISOString().slice(0, 10);
}

/**
 * Datas de referência dos ciclos vizinhos. O fim do ciclo é exclusivo (é o
 * início do próximo), então ele mesmo serve de referência para o próximo, e
 * a véspera do início cai no anterior. Quem decide os limites é o banco
 * (`get_billing_period`), com o dia de ciclo da pessoa.
 */
export function neighborCycles(summary: Pick<CycleSummary, "start_date" | "end_date">, today: string) {
  return {
    previous: dayBefore(summary.start_date),
    // Ciclo que ainda não começou não tem o que mostrar.
    next: summary.end_date <= today ? summary.end_date : null,
  };
}

/** Último dia do ciclo, para filtros inclusivos (a lista de gastos usa `lte`). */
export function lastDayOfCycle(summary: Pick<CycleSummary, "end_date">): string {
  return dayBefore(summary.end_date);
}

const MONTHS = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const MONTHS_SHORT = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

/**
 * Rótulo do ciclo entre as setas do seletor, como o Calendário do iOS.
 * Ciclo que começa no dia 1 é um mês ("novembro"); os outros mostram as
 * pontas ("10 mar a 9 abr"). O ano só aparece fora do ano corrente.
 */
export function cycleLabel(summary: Pick<CycleSummary, "start_date" | "end_date">, today: string): string {
  const [sy, sm, sd] = summary.start_date.split("-").map(Number);
  const [ly, lm, ld] = lastDayOfCycle(summary).split("-").map(Number);
  const thisYear = Number(today.slice(0, 4));
  const year = ly !== thisYear || sy !== thisYear ? ` de ${ly}` : "";
  if (sd === 1) return `${MONTHS[sm - 1]}${year}`;
  return `${sd} ${MONTHS_SHORT[sm - 1]} a ${ld} ${MONTHS_SHORT[lm - 1]}${year}`;
}
