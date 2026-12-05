/**
 * Regra do alerta de meta: quando avisar e com que texto.
 *
 * A meta é um LIMITE de gasto do ciclo. Dois limiares, cada um avisado uma
 * vez por ciclo (o índice único em `notifications` garante): 80% e 100%.
 * Quem pula direto de 70% para 105% recebe só o de 100%.
 */

export type GoalAlertType = 'GOAL_80' | 'GOAL_100';

export interface GoalAlert {
  type: GoalAlertType;
  title: string;
  body: string;
  percentage: number;
}

const brl = (value: number) =>
  value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

export function goalAlert(spent: number, limit: number): GoalAlert | null {
  if (!(limit > 0) || !(spent > 0)) return null;
  const ratio = spent / limit;
  const percentage = Math.round(ratio * 100);

  if (ratio >= 1) {
    return {
      type: 'GOAL_100',
      title: 'Você passou do limite do ciclo',
      body: `Gasto de ${brl(spent)} para um limite de ${brl(limit)}. Veja onde dá para cortar.`,
      percentage,
    };
  }
  if (ratio >= 0.8) {
    return {
      type: 'GOAL_80',
      title: 'Você está perto do limite do ciclo',
      body: `Já foram ${percentage}% do limite: ${brl(spent)} de ${brl(limit)}.`,
      percentage,
    };
  }
  return null;
}

export interface CategoryVariation {
  category_id: string;
  category_name: string;
  current_amount: number;
  previous_amount: number;
  variation_percent: number;
}

/**
 * Categorias cujo gasto no ciclo atual JÁ passou em 20% ou mais o total do
 * ciclo anterior inteiro. Só aumentos: o ciclo atual está em andamento, então
 * "redução" no meio do ciclo não diz nada, e categoria sem gasto anterior não
 * tem base de comparação.
 */
export function categoryIncreases(
  current: Record<string, { total: number; name: string }>,
  previous: Record<string, { total: number; name: string }>,
  threshold = 20,
): CategoryVariation[] {
  const out: CategoryVariation[] = [];
  for (const [id, now] of Object.entries(current)) {
    const before = previous[id]?.total ?? 0;
    if (before <= 0) continue;
    const variation = ((now.total - before) / before) * 100;
    if (variation >= threshold) {
      out.push({
        category_id: id,
        category_name: now.name,
        current_amount: now.total,
        previous_amount: before,
        variation_percent: Number(variation.toFixed(1)),
      });
    }
  }
  return out.sort((a, b) => b.variation_percent - a.variation_percent);
}
