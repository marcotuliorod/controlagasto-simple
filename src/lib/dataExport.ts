/**
 * Portabilidade (LGPD, art. 18, V): a pessoa baixa os próprios gastos e
 * entradas em CSV, montado no navegador. As exportações de relatório saíram
 * do produto; esta fica em Ajustes porque é direito do titular.
 */
import { supabase } from "@/integrations/supabase/client";

type Cell = string | number | null | undefined;

/** Uma célula de CSV com `;` (o Excel em pt-BR abre direto) e aspas quando precisa. */
function cell(value: Cell): string {
  if (value === null || value === undefined) return "";
  const text = String(value);
  return /[;"\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function toCsv(header: string[], rows: Cell[][]): string {
  return [header, ...rows].map((r) => r.map(cell).join(";")).join("\r\n");
}

/** Valor com vírgula decimal, como no extrato do banco. */
const amount = (v: number | string) => Number(v).toFixed(2).replace(".", ",");

export async function buildDataExport(): Promise<string> {
  const [expenses, movements] = await Promise.all([
    supabase
      .from("expenses")
      .select("date, merchant, amount, notes, installment_number, installment_total, categories(name), accounts(name)")
      .order("date"),
    supabase.from("money_movements").select("date, description, amount, kind").order("date"),
  ]);
  if (expenses.error) throw expenses.error;
  if (movements.error) throw movements.error;

  const kindLabel: Record<string, string> = {
    income: "entrada",
    investment: "aporte",
    redemption: "resgate",
    yield: "rendimento",
    refund: "estorno",
  };

  const rows: Cell[][] = [
    ...(expenses.data ?? []).map((e) => [
      e.date,
      "gasto",
      e.merchant,
      amount(e.amount),
      (e.categories as { name?: string } | null)?.name,
      (e.accounts as { name?: string } | null)?.name,
      e.installment_total ? `${e.installment_number}/${e.installment_total}` : "",
      e.notes,
    ]),
    ...(movements.data ?? []).map((m) => [m.date, kindLabel[m.kind] ?? m.kind, m.description, amount(m.amount), "", "", "", ""]),
  ].sort((a, b) => String(a[0]).localeCompare(String(b[0])));

  // BOM: sem ele o Excel lê o UTF-8 como Latin-1 e estraga os acentos.
  return "﻿" + toCsv(["data", "tipo", "descricao", "valor", "categoria", "conta", "parcela", "observacao"], rows);
}

export function downloadText(fileName: string, text: string, type = "text/csv;charset=utf-8") {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.click();
  URL.revokeObjectURL(url);
}
