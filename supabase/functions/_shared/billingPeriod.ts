/**
 * Ciclo de faturamento no servidor.
 *
 * Mesma regra de `get_billing_period()` no banco e de `src/lib/dateRange.ts`
 * no app: o ciclo começa no dia `cycleDay` (1–28) e termina, exclusivo, no
 * mesmo dia do mês seguinte. O rótulo é o `YYYY-MM` do início — é a chave de
 * `monthly_goals.month` e `category_goals.month`.
 *
 * Fica em TypeScript puro para as edge functions não dependerem de uma ida ao
 * banco por período e para a regra ter teste Deno ao lado.
 */

export interface BillingPeriod {
  /** Primeiro dia do ciclo, `YYYY-MM-DD`. */
  start: string;
  /** Primeiro dia do ciclo seguinte (exclusivo), `YYYY-MM-DD`. */
  end: string;
  /** `YYYY-MM` do início do ciclo. */
  label: string;
}

const iso = (y: number, m: number, d: number) =>
  new Date(Date.UTC(y, m - 1, d)).toISOString().slice(0, 10);

/** Dia do ciclo válido: inteiro de 1 a 28; qualquer outra coisa vira 1. */
export function normalizeCycleDay(value: unknown): number {
  const day = Number(value);
  return Number.isInteger(day) && day >= 1 && day <= 28 ? day : 1;
}

/**
 * "Hoje" no fuso do usuário. O runtime roda em UTC: depois das 21h de
 * Brasília o UTC já está no dia seguinte, e o ciclo viraria um dia antes.
 */
export function todayInSaoPaulo(now: Date = new Date()): string {
  return now.toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
}

/** Ciclo que contém `reference` (`YYYY-MM-DD`). */
export function billingPeriodFor(cycleDay: unknown, reference: string): BillingPeriod {
  const day = normalizeCycleDay(cycleDay);
  const [y, m, d] = reference.split('-').map(Number);
  // Antes do dia do ciclo, o ciclo vigente começou no mês anterior.
  const startMonth = d >= day ? m : m - 1;
  const start = iso(y, startMonth, day);
  const [sy, sm] = start.split('-').map(Number);
  return { start, end: iso(sy, sm + 1, day), label: start.slice(0, 7) };
}

/** Ciclo imediatamente anterior a `period`. */
export function previousBillingPeriod(cycleDay: unknown, period: BillingPeriod): BillingPeriod {
  const [y, m, d] = period.start.split('-').map(Number);
  return billingPeriodFor(cycleDay, iso(y, m, d - 1));
}

/** "05/11 a 04/12": o intervalo como o usuário lê, com o fim inclusivo. */
export function describePeriod(period: BillingPeriod): string {
  const [ey, em, ed] = period.end.split('-').map(Number);
  const lastDay = iso(ey, em, ed - 1);
  const br = (date: string) => `${date.slice(8, 10)}/${date.slice(5, 7)}`;
  return `${br(period.start)} a ${br(lastDay)}`;
}
