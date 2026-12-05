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
  assertEquals(classifyTransaction("RESG.BB FUNDOS RENDA FIXA", "credit"), "redemption");
  assertEquals(classifyTransaction("CDB APLICACAO", "debit"), "investment");
});

Deno.test("classifyTransaction: benefício público só a crédito; débito com repasse é gasto", () => {
  assertEquals(classifyTransaction("INSS BENEFICIO", "credit"), "government");
  assertEquals(classifyTransaction("Restituição do IRPF", "credit"), "government");
  // Regra antiga, de conta de prefeitura, escondia débito de pessoa física.
  assertEquals(classifyTransaction("Repasse aluguel", "debit"), "expense");
  assertEquals(classifyTransaction("REPASSE FPE/FPM", "credit"), "income");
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

// Parecer financeiro de 05/12/2026 (https://claude.ai/artifact/KVDYUvsTeGKpNyYJ5nPVYr).

Deno.test("classifyTransaction: caixinha e RDB são aporte; volta é resgate, não renda (E2)", () => {
  assertEquals(classifyTransaction("Aplicação RDB", "debit"), "investment");
  assertEquals(classifyTransaction("Dinheiro guardado", "debit"), "investment");
  assertEquals(classifyTransaction("Aplicação em caixinha", "debit"), "investment");
  assertEquals(classifyTransaction("APLICACAO TESOURO DIRETO", "debit"), "investment");
  assertEquals(classifyTransaction("Resgate RDB", "credit"), "redemption");
  assertEquals(classifyTransaction("Dinheiro resgatado da caixinha", "credit"), "redemption");
  assertEquals(classifyTransaction("Resgate Tesouro Selic", "credit"), "redemption");
});

Deno.test("classifyTransaction: rendimento é renda de capital, separado de salário", () => {
  assertEquals(classifyTransaction("Rendimento poupança", "credit"), "yield");
  assertEquals(classifyTransaction("REND PAGO APLIC AUT MAIS", "credit"), "yield");
  assertEquals(classifyTransaction("Rendimento da aplicação RDB", "credit"), "yield");
  assertEquals(classifyTransaction("CREDITO SALARIO", "credit"), "income");
});

Deno.test("classifyTransaction: estorno abate o gasto e não é renda (E3)", () => {
  assertEquals(classifyTransaction("Estorno - Amazon", "credit"), "refund");
  assertEquals(classifyTransaction("Estorno de \"Mercado Livre\"", "credit"), "refund");
  assertEquals(classifyTransaction("Cancelamento de compra Magalu", "credit"), "refund");
  // Débito de estorno desfaz um crédito recebido: fica fora.
  assertEquals(classifyTransaction("Estorno de Pix recebido", "debit"), "ignore");
});

Deno.test("classifyTransaction: aposta é gasto mesmo por Pix; prêmio abate (E7)", () => {
  assertEquals(classifyTransaction("Transferência enviada pelo Pix 77POKER LTDA", "debit"), "expense");
  assertEquals(classifyTransaction("Pix enviado BET365", "debit"), "expense");
  assertEquals(classifyTransaction("BETANO*DEPOSITO", "debit"), "expense");
  assertEquals(classifyTransaction("Transferência recebida pelo Pix 77POKER LTDA", "credit"), "refund");
  // "Alphabet" não é casa de aposta.
  assertEquals(classifyTransaction("GOOGLE ALPHABET", "debit"), "expense");
  assertEquals(classifyTransaction("Transferência enviada pelo Pix Maria Souza", "debit"), "transfer");
});

Deno.test("classifyTransaction: pagamento da fatura Nubank na própria fatura (E1)", () => {
  assertEquals(classifyTransaction("Pagamento em 30 JUN", "credit"), "card_payment");
});

Deno.test("classifyTransaction: saque e encargos continuam gasto", () => {
  assertEquals(classifyTransaction("Saque 24h", "debit"), "expense");
  assertEquals(classifyTransaction("Juros de dívida encerrada", "debit"), "expense");
  assertEquals(classifyTransaction('IOF de "Anthropic* Claude Sub"', "debit"), "expense");
});

const todas: UserCategory[] = [
  "Juros e tarifas", "Apostas", "Dinheiro sacado", "Alimentação", "Transporte", "Saúde",
  "Moradia", "Educação", "Lazer", "Compras", "Serviços",
].map((name) => ({ id: name, name, icon: null, color: null }));

const categoria = (descricao: string) =>
  suggestCategory(descricao, extractMerchant(descricao), todas, {}).name;

Deno.test("suggestCategory: palavra inteira, não pedaço de palavra (E5)", () => {
  assertEquals(categoria("Drogasil"), "Saúde");
  assertEquals(categoria("Raia Drogasil"), "Saúde");
  assertEquals(categoria("Netflix.com"), "Lazer");
  assertEquals(categoria("Barbearia do Zé"), "Sem categoria");
  assertEquals(categoria("Embarque Aeroporto"), "Sem categoria");
  assertEquals(categoria("Loja 1999"), "Sem categoria");
  assertEquals(categoria("Oito Bits"), "Sem categoria");
  assertEquals(categoria("Mojuba Bar"), "Alimentação");
  assertEquals(categoria("99 Taxi"), "Transporte");
  assertEquals(categoria("Oi Fibra"), "Moradia");
  assertEquals(categoria("Supermercados Bh"), "Alimentação");
  assertEquals(categoria("Café do Ponto"), "Alimentação");
  assertEquals(categoria("Smart Fit"), "Saúde");
});

Deno.test("suggestCategory: juros, IOF e tarifa em Juros e tarifas (E6)", () => {
  assertEquals(categoria('IOF de "Anthropic* Claude Sub"'), "Juros e tarifas");
  assertEquals(categoria("Juros rotativo"), "Juros e tarifas");
  assertEquals(categoria("Tarifa pacote de serviços"), "Juros e tarifas");
  assertEquals(categoria("Anuidade Nubank"), "Juros e tarifas");
});

Deno.test("suggestCategory: sem a categoria nova, encargo cai em Serviços", () => {
  const antigas = todas.filter((c) => c.name !== "Juros e tarifas");
  assertEquals(suggestCategory("Juros rotativo", "Juros Rotativo", antigas, {}).name, "Serviços");
});

Deno.test("suggestCategory: apostas e saque têm categoria própria (E7)", () => {
  assertEquals(categoria("Bet365"), "Apostas");
  assertEquals(categoria("Transferência enviada pelo Pix 77POKER LTDA"), "Apostas");
  assertEquals(categoria("Saque 24h Banco24horas"), "Dinheiro sacado");
});

Deno.test("extractMerchant: CPF e CNPJ não ficam no nome do comércio (E11)", () => {
  assertEquals(extractMerchant("11.222.333 Pedro Andres"), "Pedro Andres");
  assertEquals(
    extractMerchant("Transferência enviada pelo Pix Ciclano de Souza - •••.444.555-•• - BCO"),
    "Ciclano De Souza",
  );
  assertEquals(extractMerchant("Transferência enviada pelo Pix 11 222 333 SICRANA REGINA"), "Sicrana Regina");
  assertEquals(extractMerchant("77POKER LTDA - 61.642.465/0001-30 - EFÍ S.A."), "77poker Ltda");
});
