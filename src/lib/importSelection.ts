/**
 * O que cada linha importada vira (PR 2 da redução de escopo).
 *
 * - `expense` (e transferência que a pessoa confirmou como gasto) → `expenses`.
 * - `income`, `yield`, `investment`, `redemption` e `refund` →
 *   `money_movements`, para o app saber quanto entrou, quanto foi guardado ou
 *   resgatado e quanto voltou de estorno (parecer financeiro de 05/12).
 * - O resto (pagamento de fatura, repasse, saldo) não é gravado.
 */
import type { ClassifiedTransaction } from "@/hooks/useImportTransactions";

export type MovementKind = "income" | "investment" | "redemption" | "yield" | "refund";

const MOVEMENT_KINDS: readonly string[] = ["income", "investment", "redemption", "yield", "refund"];

export function movementKind(t: Pick<ClassifiedTransaction, "classification">): MovementKind | null {
  return MOVEMENT_KINDS.includes(t.classification ?? "") ? (t.classification as MovementKind) : null;
}

/** Marcada por padrão: gasto ou entrada que não parece duplicata. */
export function selectedByDefault(t: ClassifiedTransaction): boolean {
  if (t.isDuplicate) return false;
  return t.classification === "expense" || movementKind(t) !== null;
}

export function splitSelected<T extends ClassifiedTransaction>(transactions: T[]) {
  const chosen = transactions.filter((t) => t.selected === true);
  return {
    expenses: chosen.filter((t) => t.classification === "expense"),
    movements: chosen.filter((t) => movementKind(t) !== null),
  };
}

/** "2 gastos e 1 entrada", "1 gasto", "3 entradas". */
export function importLabel(expenses: number, movements: number): string {
  const parts: string[] = [];
  if (expenses > 0) parts.push(`${expenses} ${expenses === 1 ? "gasto" : "gastos"}`);
  if (movements > 0) parts.push(`${movements} ${movements === 1 ? "entrada" : "entradas"}`);
  return parts.join(" e ");
}

/** Chave da regra de categoria; igual a `merchantKey` de `_shared/importParsers.ts`. */
export function merchantKey(merchant: string): string {
  return merchant.toLowerCase().replace(/\s+/g, " ").trim().slice(0, 200);
}
