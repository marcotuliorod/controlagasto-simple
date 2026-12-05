import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import {
  classifyTransaction,
  detectBank,
  extractMerchant,
  suggestCategory,
  type UserCategory,
} from "./transactionClassification.ts";

// Portado de src/lib/bankPatterns.test.ts, que testava uma cópia desta lógica
// que o app nunca executava.

Deno.test("detectBank: reconhece Nubank, Itaú (com e sem acento) e BB", () => {
  assertEquals(detectBank("Extrato Nubank - Conta corrente\nNu Pagamentos S.A.")?.name, "nubank");
  assertEquals(detectBank("ITAU UNIBANCO - Extrato")?.name, "itau");
  assertEquals(detectBank("Itaú Unibanco S.A.")?.name, "itau");
  assertEquals(detectBank("Extrato Conta Corrente - BB S.A.")?.name, "banco_do_brasil");
  assertEquals(detectBank("Banco Inter S.A.")?.name, "inter");
  assertEquals(detectBank("C6 Bank S.A.")?.name, "c6");
});

Deno.test("detectBank: null quando nenhum banco casa", () => {
  assertEquals(detectBank("Extrato de conta genérico sem identificação de banco"), null);
});

Deno.test("classifyTransaction: saldo e total são ignorados, em qualquer sentido", () => {
  assertEquals(classifyTransaction("SALDO ANTERIOR", "credit"), "ignore");
  assertEquals(classifyTransaction("Total Geral", "debit"), "ignore");
});

Deno.test("classifyTransaction: investimento, inclusive resgate a crédito", () => {
  assertEquals(classifyTransaction("APL.BB FUNDOS RENDA FIXA", "debit"), "investment");
  assertEquals(classifyTransaction("RESG.BB FUNDOS RENDA FIXA", "credit"), "investment");
  assertEquals(classifyTransaction("CDB APLICACAO", "debit"), "investment");
});

Deno.test("classifyTransaction: repasse governamental", () => {
  assertEquals(classifyTransaction("REPASSE FPE/FPM", "credit"), "government");
});

Deno.test("classifyTransaction: receita explícita vence o sentido do lançamento", () => {
  assertEquals(classifyTransaction("PIX RECEBIDO João Silva", "debit"), "income");
  assertEquals(classifyTransaction("DOC RECEBIDO Empresa", "debit"), "income");
  assertEquals(classifyTransaction("Depósito não identificado", "credit"), "income");
});

Deno.test("classifyTransaction: transferência vai para revisão", () => {
  assertEquals(classifyTransaction("PIX ENVIADO Maria Souza", "debit"), "transfer");
  assertEquals(classifyTransaction("TRF ENTRE CONTAS", "debit"), "transfer");
});

Deno.test("classifyTransaction: gasto explícito e débito sem regra viram despesa", () => {
  assertEquals(classifyTransaction("COMPRA CARTAO SUPERMERCADO ABC", "debit"), "expense");
  assertEquals(classifyTransaction("LOJA XYZ PAGAMENTO", "debit"), "expense");
});

Deno.test("classifyTransaction: encargo de rotativo e IOF continuam sendo gasto", () => {
  // Custo real pago pelo usuário: escondê-lo contraria a proposta do app.
  assertEquals(classifyTransaction("ENCARGOS ROTATIVO", "debit"), "expense");
  assertEquals(classifyTransaction("IOF ADICIONAL", "debit"), "expense");
});

Deno.test("extractMerchant: limpa prefixo, data, asterisco e separador", () => {
  assertEquals(extractMerchant(""), "");
  assertEquals(extractMerchant("PIX ENVIADO PADARIA DO JOAO"), "Padaria Do Joao");
  assertEquals(extractMerchant("COMPRA CARTAO 25/12 RESTAURANTE SABOR"), "Restaurante Sabor");
  assertEquals(extractMerchant("UBER *TRIP"), "Uber Trip");
  assertEquals(extractMerchant("POSTO SHELL - AVENIDA PRINCIPAL"), "Posto Shell");
  assertEquals(extractMerchant("123456789"), "123456789");
});

const categorias: UserCategory[] = [
  { id: "c-alim", name: "Alimentação", icon: null, color: null },
  { id: "c-transp", name: "Transporte", icon: null, color: null },
];

Deno.test("suggestCategory: histórico do usuário vence palavra-chave", () => {
  const s = suggestCategory("IFOOD", "Ifood", categorias, { ifood: "c-transp" });
  assertEquals(s, { id: "c-transp", name: "Transporte", confidence: "high" });
});

Deno.test("suggestCategory: palavra-chave casa a categoria do usuário pelo nome", () => {
  const s = suggestCategory("IFOOD *PEDIDO", "Ifood Pedido", categorias, {});
  assertEquals(s, { id: "c-alim", name: "Alimentação", confidence: "medium" });
});

Deno.test("suggestCategory: sem regra nem histórico fica sem categoria", () => {
  const s = suggestCategory("XPTO LTDA", "Xpto Ltda", categorias, {});
  assertEquals(s, { id: null, name: "Sem categoria", confidence: "low" });
});

Deno.test("classifyTransaction: pagamento de fatura não é gasto nem renda", () => {
  assertEquals(classifyTransaction("Pagamento de fatura", "debit"), "card_payment");
  assertEquals(classifyTransaction("PGTO FATURA CARTAO", "debit"), "card_payment");
  assertEquals(classifyTransaction("PAG FAT CARTAO ITAU", "debit"), "card_payment");
  assertEquals(classifyTransaction("Pagamento recebido", "credit"), "card_payment");
  assertEquals(classifyTransaction("Pagamento em 30 JUN", "credit"), "card_payment");
  // Boleto comum continua gasto.
  assertEquals(classifyTransaction("Pagamento de boleto efetuado", "debit"), "expense");
});
