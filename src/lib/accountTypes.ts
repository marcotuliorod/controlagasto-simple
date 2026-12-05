/**
 * Tipos de conta e seus rótulos. Espelha o CHECK de `accounts.type` no banco.
 *
 * Antes cada tela tinha a sua lista: o formulário e o card conheciam os seis
 * tipos, o painel da conta só três e mostrava "Outro" para cartão e
 * investimento.
 */
export const ACCOUNT_TYPE_LABELS = {
  wallet: "Carteira",
  checking: "Conta Corrente",
  savings: "Poupança",
  credit_card: "Cartão de Crédito",
  debit_card: "Cartão de Débito",
  investment: "Investimento",
} as const;

export type AccountType = keyof typeof ACCOUNT_TYPE_LABELS;

export const ACCOUNT_TYPE_OPTIONS = (
  Object.entries(ACCOUNT_TYPE_LABELS) as [AccountType, string][]
).map(([value, label]) => ({ value, label }));

export function accountTypeLabel(type: string | null | undefined): string {
  return ACCOUNT_TYPE_LABELS[type as AccountType] ?? "Outro";
}
