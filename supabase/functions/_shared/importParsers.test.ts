import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import {
  csvRowsToRaw,
  detectInstallment,
  merchantKey,
  parseAmount,
  parseCSV,
  parseDate,
  parseOFX,
} from "./importParsers.ts";

Deno.test("parseCSV: detecta ponto e vírgula, aspas e cabeçalho em minúsculas", () => {
  const { headers, rows } = parseCSV('Data;"Descrição";Valor\n01/11/2026;"PADARIA; CENTRO";-12,50\n\n');
  assertEquals(headers, ["data", "descrição", "valor"]);
  assertEquals(rows, [["01/11/2026", "PADARIA; CENTRO", "-12,50"]]);
});

Deno.test("parseDate: formatos brasileiro, ISO e ano curto", () => {
  assertEquals(parseDate("5/3/2026"), "2026-03-05");
  assertEquals(parseDate("2026-03-05"), "2026-03-05");
  assertEquals(parseDate("05/03/26"), "2026-03-05");
  assertEquals(parseDate("ontem"), null);
});

Deno.test("parseAmount: formato brasileiro, sinal e parênteses", () => {
  assertEquals(parseAmount("R$ 1.234,56"), 1234.56);
  assertEquals(parseAmount("-45,90"), -45.9);
  assertEquals(parseAmount("(10,00)"), -10);
  assertEquals(parseAmount("abc"), null);
});

Deno.test("csvRowsToRaw: sinal define o tipo; coluna de tipo vence o sinal", () => {
  const raw = csvRowsToRaw(
    [
      ["01/11/2026", "MERCADO", "-10,00", ""],
      ["02/11/2026", "SALARIO", "3500,00", ""],
      ["03/11/2026", "LOJA", "20,00", "D"],
      ["xx", "LIXO", "1,00", ""],
    ],
    { date: 0, description: 1, amount: 2, type: 3 },
  );
  assertEquals(raw.map((r) => [r.type, r.amount, r.originalRow]), [
    ["debit", 10, 2],
    ["credit", 3500, 3],
    ["debit", 20, 4],
  ]);
});

Deno.test("parseOFX: lê data, valor, nome e memo", () => {
  const ofx = `<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261102120000<TRNAMT>-42.10<NAME>PADARIA<MEMO>COMPRA PADARIA</STMTTRN>`;
  assertEquals(parseOFX(ofx), [
    { date: "2026-11-02", description: "COMPRA PADARIA", name: "PADARIA", amount: 42.1, type: "debit", originalRow: 1 },
  ]);
});

Deno.test("detectInstallment: com a palavra parcela ou NN/NN no fim", () => {
  assertEquals(detectInstallment("LOJA X - Parcela 3/10"), { number: 3, total: 10 });
  assertEquals(detectInstallment("MAGALU PARC 02/12"), { number: 2, total: 12 });
  assertEquals(detectInstallment("CURSO parcela 1 de 6"), { number: 1, total: 6 });
  assertEquals(detectInstallment("AMAZON 04/06"), { number: 4, total: 6 });
});

Deno.test("detectInstallment: não confunde data nem número solto", () => {
  assertEquals(detectInstallment("PIX 12/03 MERCADO"), null);
  assertEquals(detectInstallment("COMPRA 15/03"), null);
  assertEquals(detectInstallment("UBER 1/1"), null);
  assertEquals(detectInstallment("PADARIA"), null);
});

Deno.test("merchantKey: minúsculas e espaço simples", () => {
  assertEquals(merchantKey("  Padaria   Pão  Quente "), "padaria pão quente");
});
