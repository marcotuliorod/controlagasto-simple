import { format, parseISO } from "date-fns";

/**
 * Datas "só dia" (`YYYY-MM-DD`, como `expenses.date`) precisam ser lidas como
 * data LOCAL. `new Date("2026-12-05")` interpreta a string como meia-noite UTC,
 * e no Brasil (UTC-3) isso vira 04/12 às 21h — a lista, o dashboard e os
 * relatórios mostravam todo gasto com um dia a menos. `parseISO` do date-fns
 * trata a forma só-data como horário local.
 */
export function parseDateOnly(value: string): Date {
  return parseISO(value);
}

/** `YYYY-MM-DD` → `dd/MM/yyyy`, sem deslocar o dia pelo fuso. */
export function formatDateBR(value: string): string {
  if (!value) return "";
  return format(parseDateOnly(value), "dd/MM/yyyy");
}

/**
 * Hoje em `YYYY-MM-DD` no fuso do usuário. `new Date().toISOString()` dá a data
 * em UTC: depois das 21h no Brasil já é "amanhã", e o relatório abria com o
 * período errado (e `max` do campo de data deixava escolher o dia seguinte).
 */
export function todayISO(now: Date = new Date()): string {
  return format(now, "yyyy-MM-dd");
}

const PAYMENT_METHOD_LABELS: Record<string, string> = {
  pix: "PIX",
  credit_card: "Cartão de crédito",
  credit: "Crédito",
  debit_card: "Cartão de débito",
  debit: "Débito",
  cash: "Dinheiro",
  boleto: "Boleto",
  transfer: "Transferência",
  other: "Outro",
};

/**
 * Rótulo legível da forma de pagamento. A importação grava códigos
 * (`credit_card`, `debit_card`, `pix`) e a edição manual grava rótulos
 * ("Crédito", "PIX"); a lista exibia o código cru para o usuário.
 */
export function formatPaymentMethod(value: string | null | undefined): string {
  if (!value) return "";
  return PAYMENT_METHOD_LABELS[value.toLowerCase()] ?? value;
}
