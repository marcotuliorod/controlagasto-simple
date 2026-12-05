/**
 * O que cada linha importada vira (PR 2 da redução de escopo).
 *
 * - `expense` (e transferência que a pessoa confirmou como gasto) → `expenses`.
 * - `income`, `yield`, `investment`, `redemption` e `refund` →
 *   `money_movements`, para o app saber quanto entrou, quanto foi guardado ou
 *   resgatado e quanto voltou de estorno (parecer financeiro de 05/12).
 * - Crédito na fatura do cartão é estorno, não renda (parecer financeiro):
 *   casado com a compra do mesmo arquivo, os dois se anulam e nenhum é
 *   gravado; sem compra de origem, vira `refund`, que abate o gasto do ciclo.
 * - O resto (pagamento de fatura, repasse, saldo) não é gravado.
 */
import type { ClassifiedTransaction } from "@/hooks/useImportTransactions";

export type MovementKind = "income" | "investment" | "redemption" | "yield" | "refund";

const MOVEMENT_KINDS: readonly string[] = ["income", "investment", "redemption", "yield", "refund"];

export function movementKind(t: Pick<ClassifiedTransaction, "classification" | "refund">): MovementKind | null {
  if (t.refund) return "refund";
  return MOVEMENT_KINDS.includes(t.classification ?? "") ? (t.classification as MovementKind) : null;
}

/** Marcada por padrão: gasto ou entrada que não parece duplicata nem estorno casado. */
export function selectedByDefault(t: ClassifiedTransaction): boolean {
  if (t.isDuplicate || t.refundPair !== undefined) return false;
  return t.classification === "expense" || movementKind(t) !== null;
}

/**
 * O arquivo é fatura de cartão? Qualquer um destes sinais basta: o nome do
 * arquivo, a conta escolhida ser cartão, ou um pagamento de fatura aparecer
 * como crédito (no extrato da conta ele é débito).
 */
export function isCardBill(
  fileName: string,
  transactions: Pick<ClassifiedTransaction, "classification" | "type">[],
  accountType?: string | null,
): boolean {
  if (/fatura|cart[aã]o|card/i.test(fileName)) return true;
  if (accountType === "credit_card") return true;
  return transactions.some((t) => t.classification === "card_payment" && t.type === "credit");
}

/**
 * Na fatura, crédito classificado como renda é estorno. Procura a compra do
 * mesmo valor e do mesmo estabelecimento no arquivo: achou, as duas linhas se
 * anulam (desmarcadas); não achou, o crédito vira estorno avulso.
 */
export function markRefunds<T extends ClassifiedTransaction>(transactions: T[], cardBill: boolean): T[] {
  if (!cardBill) return transactions;
  const out = transactions.map((t) => ({ ...t }));
  const used = new Set<number>();

  for (const credit of out) {
    if (credit.type !== "credit" || !["income", "refund"].includes(credit.classification ?? "") || credit.isDuplicate) continue;
    credit.refund = true;
    const key = merchantKey(credit.merchant).slice(0, 10);
    const purchase = out.find(
      (t) =>
        t.classification === "expense" &&
        t.type === "debit" &&
        !used.has(t.originalRow) &&
        Math.abs(t.amount - credit.amount) < 0.01 &&
        key.length > 0 &&
        merchantKey(t.merchant).startsWith(key),
    );
    if (purchase) {
      used.add(purchase.originalRow);
      purchase.refundPair = credit.originalRow;
      credit.refundPair = purchase.originalRow;
    }
  }
  return out;
}

export function splitSelected<T extends ClassifiedTransaction>(transactions: T[]) {
  const chosen = transactions.filter((t) => t.selected === true);
  return {
    expenses: chosen.filter((t) => t.classification === "expense"),
    movements: chosen.filter((t) => movementKind(t) !== null),
  };
}

/** "2 gastos e 1 entrada", "1 gasto", "3 entradas" (estorno conta como entrada). */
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
