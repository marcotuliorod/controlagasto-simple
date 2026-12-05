/**
 * Regras de negócio da importação: qual banco, o que é gasto, qual categoria.
 *
 * Fonte única. Antes existiam duas cópias divergentes: esta lógica embutida
 * em `process-import-file/index.ts` (a que roda) e `src/lib/bankPatterns.ts`
 * no frontend (mais completa, testada, e nunca chamada — o app só importava
 * o tipo). Melhorias feitas no frontend não chegavam ao usuário.
 *
 * Fica fora, de propósito: encargos de rotativo e IOF continuam sendo gasto.
 * São custo real que o usuário paga, e esconder isso iria contra a proposta
 * de educação financeira do app.
 *
 * Regra que orienta tudo aqui (parecer financeiro de 05/12/2026,
 * https://claude.ai/artifact/KVDYUvsTeGKpNyYJ5nPVYr): gasto é dinheiro que
 * sai do patrimônio da pessoa para um terceiro. O que só muda o dinheiro de
 * lugar entre contas dela — pagar a própria fatura, guardar na caixinha,
 * resgatar — não é gasto nem renda.
 */

export interface BankInfo {
  name: string;
  code: string;
  displayName: string;
  patterns: RegExp[];
}

export const SUPPORTED_BANKS: BankInfo[] = [
  {
    name: 'banco_do_brasil',
    code: '001',
    displayName: 'Banco do Brasil',
    patterns: [/banco\s*do\s*brasil/i, /\bB\.?B\b/i, /BB\s*S\.?A/i]
  },
  {
    name: 'itau',
    code: '341',
    displayName: 'Itaú',
    patterns: [/ita[uú]/i, /itauunibanco/i]
  },
  {
    name: 'bradesco',
    code: '237',
    displayName: 'Bradesco',
    patterns: [/bradesco/i]
  },
  {
    name: 'nubank',
    code: '260',
    displayName: 'Nubank',
    patterns: [/nubank/i, /nu\s*pagamentos/i]
  },
  {
    name: 'caixa',
    code: '104',
    displayName: 'Caixa Econômica Federal',
    patterns: [/caixa\s*econ[ôo]mica/i, /\bcef\b/i, /caixa\s*federal/i]
  },
  {
    name: 'santander',
    code: '033',
    displayName: 'Santander',
    patterns: [/santander/i]
  },
  {
    name: 'inter',
    code: '077',
    displayName: 'Banco Inter',
    patterns: [/banco\s*inter/i]
  },
  {
    name: 'c6',
    code: '336',
    displayName: 'C6 Bank',
    patterns: [/c6\s*bank/i]
  }
];

export type TransactionClassification = 
  | 'expense'      // Despesa real - IMPORTAR
  | 'income'       // Receita - NÃO IMPORTAR
  | 'investment'   // Aplicação (aporte) - money_movements kind investment
  | 'redemption'   // Resgate de aplicação - money_movements kind redemption
  | 'yield'        // Rendimento de aplicação - money_movements kind yield
  | 'refund'       // Estorno/cancelamento - money_movements kind refund (abate o gasto)
  | 'transfer'     // Transferência - REVISAR
  | 'government'   // Repasse governamental - NÃO IMPORTAR
  | 'card_payment' // Pagamento de fatura - NÃO IMPORTAR (os gastos vêm da fatura)
  | 'ignore';      // Saldo, total - NÃO IMPORTAR

/**
 * Pagamento de fatura de cartão. No extrato da conta, contar como gasto somaria
 * duas vezes o que já entra item a item pela fatura; na fatura, o crédito do
 * pagamento não é renda.
 */
export const CARD_PAYMENT_PATTERNS = [
  /pagamento\s+(d[ae]\s+)?fatura/i,
  /pgto\.?\s*(d[ae]\s+)?fatura/i,
  /pag\.?\s*fat(ura)?\.?\s*cart/i,
  /fatura\s+(do\s+)?cart[ãa]o\s+(de\s+cr[ée]dito)?\s*pag/i,
  /^pagamento\s+recebido\b/i,
  /^pagamento\s+em\s+\d{1,2}\s+[a-z]{3}\b/i, // Nubank, na fatura: "Pagamento em 30 JUN"
];

/**
 * Estorno e cancelamento devolvem uma compra; não são renda. Viram
 * `refund`, que `get_cycle_summary` abate do gasto do ciclo.
 */
export const REFUND_PATTERNS = [
  /\bestorno/i,
  /\bestornad[oa]/i,
  /\bcancelamento\s+(de\s+)?compra/i,
  /\bcompra\s+cancelada/i,
  /\bdevolu[çc][ãa]o\s+de\s+compra/i,
  /\bchargeback\b/i,
];

/**
 * Casas de aposta. Débito é gasto (categoria "Apostas") mesmo quando sai por
 * Pix, sem passar por revisão de transferência; crédito é prêmio, que não é
 * renda: entra como `refund` e abate o gasto do ciclo.
 */
export const GAMBLING_PATTERNS = [
  /\bbets?\b/i,
  /\b(bet365|betano|sportingbet|pixbet|superbet|betfair|betnacional|estrelabet|estrela\s+bet|novibet|blaze|esportes\s+da\s+sorte|vai\s+de\s+bet|apostaganha|aposta\s+ganha)\b/i,
  /\bpoker\b|\d+poker\b|pokerstars/i,
  /\bcassino\b|\bcasino\b/i,
  /\bapostas?\b/i,
  /pay4fun/i,
];

/**
 * Bancos digitais: caixinha, RDB, "dinheiro guardado". Débito é aporte;
 * crédito é resgate. Antes, débito caía no padrão "débito é gasto" e o resgate
 * virava renda: quem poupava aparecia gastando mais e ganhando mais.
 */
export const SAVINGS_PATTERNS = [
  /\brdb\b/i,
  /caixinha/i,
  /dinheiro\s+(guardado|resgatado)/i,
  /\bguardad[oa]\s+(n[ao]|em)\b/i,
  /\baplica[çc][ãa]o\b/i,
  /\b(lci|lca|cdb|cri|cra)\b/i,
  /\bresgate\b/i,
];

/** Rendimento de aplicação: renda de capital, separada de salário. */
export const YIELD_PATTERNS = [
  /\brendimento/i,
  /\brend\.?\s+(pago|aplic|poup)/i,
  /\bjuros\s+(sobre\s+)?(saldo|capital|poupan[çc]a)/i,
  /\bremunera[çc][ãa]o\s+(da\s+)?(conta|aplica)/i,
  /\bdividendos?\b|\bjcp\b/i,
];

// Patterns that should be AUTO-EXCLUDED
export const AUTO_EXCLUDE_PATTERNS = {
  investment: [
    /apl\.?\s*bb\s*fundos/i,
    /resg\.?\s*bb\s*fundos/i,
    /aplica[çc][ãa]o\s*(cdb|lci|lca|tesouro|fundos)/i,
    /resgate\s*(cdb|lci|lca|tesouro|fundos)/i,
    /poupan[çc]a\s*(aplica|resgate|dep[óo]sito)/i,
    /cdb\s*(aplica|resgate)/i,
    /fundos?\s*(exclusivo|investimento|renda)/i,
    /tesouro\s*direto/i,
  ],
  // Benefício e restituição pública: renda que não vem de trabalho. Só vale
  // para crédito — um débito com "repasse" na descrição é gasto comum. As
  // regras antigas (FPE/FPM, ICMS, SISPAG) eram de conta de prefeitura e
  // escondiam débitos de pessoa física.
  government: [
    /\binss\b/i,
    /bolsa\s+fam[íi]lia/i,
    /aux[íi]lio\s+(brasil|emergencial|g[áa]s)/i,
    /restitui[çc][ãa]o\s+(do\s+)?(ir|irpf|imposto)/i,
    /seguro[\s-]+desemprego/i,
    /\bfgts\b/i,
    /\bpis\s*\/?\s*pasep\b|\babono\s+salarial\b/i,
  ],
  income: [
    /transfer[êe]ncia\s+recebida/i,
    /trfctu\s*recebida/i,
    /cr[ée]dito\s+(sal[áa]rio|rend|prov)/i,
    /dep[óo]sito\s+(recebido|cheque|dinheiro)/i,
    /pix\s+recebido/i,
    /ted\s+recebido/i,
    /doc\s+recebido/i,
  ],
  ignore: [
    /saldo\s*(anterior|final|em\s*c\/c|inicial)/i,
    /^s\s*a\s*l\s*d\s*o$/i,
    /total\s*(geral|mensal|di[áa]rio)/i,
    /subtotal/i,
  ],
};

// Patterns that should be AUTO-INCLUDED as expenses
export const EXPENSE_PATTERNS = [
  /pagamentos?\s*diversos/i,
  /saque\s+(sem\s+cart[ãa]o|atm|terminal)/i,
  /tarifa\s*(banc[áa]ria|mensal|pacote|servi[çc]o)/i,
  /deb\s*aut/i,
  /d[ée]bito\s*autom[áa]tico/i,
  /compra\s+cart[ãa]o/i,
  /compra\s+(d[ée]bito|cr[ée]dito)/i,
  /pag\s+(boleto|titulo|conta)/i,
  /pagamento\s+(de\s+)?(conta|boleto|titulo)/i,
];

// Patterns that indicate TRANSFERS (needs review)
export const TRANSFER_PATTERNS = [
  /transfer[êe]ncia\s*(enviada)?/i,
  /\+?\s*transfer[êe]ncia/i,
  /trfctu/i,
  /trf\s+entre\s+contas/i,
  /ted\s+(enviado|efetuado)/i,
  /doc\s+(enviado|efetuado)/i,
  /pix\s+(enviado|efetuado|transferido)/i,
];

/**
 * Detect bank from PDF/statement content
 */
export function detectBank(content: string): BankInfo | null {
  for (const bank of SUPPORTED_BANKS) {
    if (bank.patterns.some(p => p.test(content))) {
      return bank;
    }
  }
  return null;
}

/**
 * Classify a transaction based on description and type
 */
export function classifyTransaction(
  description: string,
  type: 'debit' | 'credit',
): TransactionClassification {
  // 1. Always ignore balance lines
  if (AUTO_EXCLUDE_PATTERNS.ignore.some(p => p.test(description))) {
    return 'ignore';
  }

  // 2. Pagamento de fatura (débito na conta ou crédito na fatura)
  if (CARD_PAYMENT_PATTERNS.some(p => p.test(description))) {
    return 'card_payment';
  }

  // 3. Estorno devolve uma compra: abate o gasto, não é renda. Um débito de
  //    "estorno" desfaz um crédito recebido e fica fora.
  if (REFUND_PATTERNS.some(p => p.test(description))) {
    return type === 'credit' ? 'refund' : 'ignore';
  }

  // 4. Aposta: débito é gasto (inclusive Pix); prêmio abate o gasto.
  if (GAMBLING_PATTERNS.some(p => p.test(description))) {
    return type === 'debit' ? 'expense' : 'refund';
  }

  // 5. Rendimento (crédito): renda de capital, antes de "resgate"/"aplicação"
  //    para "Rendimento da aplicação" não virar resgate.
  if (type === 'credit' && YIELD_PATTERNS.some(p => p.test(description))) {
    return 'yield';
  }

  // 6. Aplicação e resgate: débito guarda, crédito volta. Nenhum dos dois é
  //    gasto ou renda.
  if (
    AUTO_EXCLUDE_PATTERNS.investment.some(p => p.test(description)) ||
    SAVINGS_PATTERNS.some(p => p.test(description))
  ) {
    return type === 'credit' ? 'redemption' : 'investment';
  }

  // 7. Benefício público, só a crédito
  if (type === 'credit' && AUTO_EXCLUDE_PATTERNS.government.some(p => p.test(description))) {
    return 'government';
  }

  // 8. Explicit income patterns
  if (AUTO_EXCLUDE_PATTERNS.income.some(p => p.test(description))) {
    return 'income';
  }

  // 9. Credits are generally income (not expenses)
  if (type === 'credit') {
    return 'income';
  }

  // 10. Check for transfer patterns (needs review)
  if (TRANSFER_PATTERNS.some(p => p.test(description))) {
    return 'transfer';
  }

  // 11. Débito sem regra (inclui os EXPENSE_PATTERNS explícitos) é gasto.
  return 'expense';
}

// Palavras-chave por nome de categoria; casam com as categorias do usuário
// pelo nome. A ordem importa: a primeira categoria com palavra que casa vence,
// então as mais específicas vêm antes ("Juros e tarifas" antes de tudo, para
// "IOF de compra na Amazon" não cair em Compras).
//
// Cada palavra casa como palavra inteira, sem acento e sem caixa. Antes era
// `includes`: "Drogasil" caía em Moradia por causa de "gas", "Netflix" por
// "net", "Barbearia" e "Embarque" em Alimentação por "bar".
export const CATEGORY_KEYWORDS: Record<string, string[]> = {
  'Juros e tarifas': ['juros', 'iof', 'multa', 'mora', 'encargo', 'encargos', 'rotativo', 'anuidade', 'tarifa', 'tarifas', 'cesta de servicos', 'pacote de servicos'],
  'Apostas': ['bet', 'bets', 'bet365', 'betano', 'sportingbet', 'pixbet', 'superbet', 'betfair', 'betnacional', 'estrelabet', 'novibet', 'blaze', 'poker', 'pokerstars', 'cassino', 'casino', 'aposta', 'apostas', 'pay4fun'],
  'Dinheiro sacado': ['saque', 'saques'],
  'Alimentação': ['ifood', 'uber eats', 'rappi', 'restaurante', 'lanchonete', 'padaria', 'supermercado', 'supermercados', 'mercado', 'acougue', 'hortifruti', 'pizza', 'pizzaria', 'burger', 'mcdonald', 'mcdonalds', 'subway', 'starbucks', 'cafe', 'bar', 'pub', 'assai', 'atacadao', 'carrefour', 'pao de acucar'],
  'Transporte': ['uber', '99', '99app', '99pop', 'cabify', 'lyft', 'taxi', 'posto', 'combustivel', 'estacionamento', 'pedagio', 'sem parar', 'onibus', 'metro', 'trem', 'bike', 'patinete', 'ipiranga', 'shell', 'petrobras'],
  'Saúde': ['farmacia', 'drogaria', 'drogasil', 'raia', 'droga raia', 'pague menos', 'panvel', 'hospital', 'clinica', 'medico', 'consulta', 'exame', 'laboratorio', 'dentista', 'psicologo', 'fisioterapia', 'academia', 'gym', 'smart fit', 'smartfit', 'unimed', 'amil', 'hapvida'],
  'Moradia': ['aluguel', 'condominio', 'iptu', 'luz', 'energia', 'enel', 'cpfl', 'cemig', 'celesc', 'light', 'agua', 'sabesp', 'copasa', 'compesa', 'gas', 'comgas', 'internet', 'vivo', 'claro', 'tim', 'oi', 'net'],
  'Educação': ['escola', 'faculdade', 'universidade', 'curso', 'udemy', 'coursera', 'alura', 'livro', 'livraria', 'papelaria', 'material escolar'],
  'Lazer': ['cinema', 'teatro', 'show', 'ingresso', 'netflix', 'spotify', 'amazon prime', 'disney', 'hbo', 'globoplay', 'youtube', 'twitch', 'steam', 'playstation', 'xbox', 'nintendo', 'jogo', 'game'],
  'Compras': ['amazon', 'mercado livre', 'mercadolivre', 'magalu', 'magazine luiza', 'americanas', 'shopee', 'aliexpress', 'shein', 'renner', 'c&a', 'riachuelo', 'zara', 'h&m', 'nike', 'adidas'],
  'Serviços': ['assinatura', 'mensalidade', 'seguro', 'seguros'],
};

/**
 * Categoria a usar quando a pessoa não tem a sugerida (conta antiga sem as
 * categorias padrão novas): o encargo continua em "Serviços", como antes.
 */
export const CATEGORY_FALLBACK: Record<string, string> = {
  'Juros e tarifas': 'Serviços',
};

/** Minúsculas, sem acento, para comparar palavra com palavra. */
export function normalizeText(text: string): string {
  return text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const KEYWORD_MATCHERS: Array<[string, RegExp[]]> = Object.entries(CATEGORY_KEYWORDS).map(
  ([category, keywords]) => [
    category,
    keywords.map(
      kw => new RegExp(`(^|[^a-z0-9&])${escapeRegExp(normalizeText(kw))}($|[^a-z0-9&])`),
    ),
  ],
);

/** Primeira categoria cuja palavra-chave aparece como palavra inteira. */
export function matchCategoryKeyword(text: string): string | null {
  // Casa de aposta tem nome que palavra inteira não pega ("77POKER LTDA").
  if (GAMBLING_PATTERNS.some(p => p.test(text))) return 'Apostas';
  const normalized = normalizeText(text);
  for (const [category, matchers] of KEYWORD_MATCHERS) {
    if (matchers.some(re => re.test(normalized))) return category;
  }
  return null;
}

export interface UserCategory {
  id: string;
  name: string;
  icon: string | null;
  color: string | null;
}

export interface CategorySuggestion {
  id: string | null;
  name: string;
  confidence: 'high' | 'medium' | 'low';
}

/**
 * Nome legível do estabelecimento a partir da descrição crua do banco.
 */
export function extractMerchant(description: string): string {
  if (!description) return '';
  
  let merchant = description
    // Remove common prefixes
    .replace(/^\+?\s*transfer[êe]ncia\s*(enviada|recebida)?(\s+pelo\s+pix)?/i, '')
    .replace(/^pagamentos?\s*diversos/i, '')
    .replace(/^sispag\s*/i, '')
    .replace(/^deb\s*aut\s*/i, '')
    .replace(/^compra\s+(cart[ãa]o|d[ée]bito|cr[ée]dito)\s*/i, '')
    .replace(/^pix\s*(enviado|recebido)?\s*/i, '')
    .replace(/^ted\s*(enviado|recebido)?\s*/i, '')
    .replace(/^doc\s*(enviado|recebido)?\s*/i, '')
    // CPF e CNPJ, inteiros ou mascarados ("•••.444.555-••", "11.222.333",
    // "61.642.465/0001-30"): documento de pessoa não é nome de comércio e não
    // pode ir para o banco nem para a IA.
    .replace(/\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}/g, '')
    .replace(/[\d•*x]{3}\.[\d•*x]{3}\.[\d•*x]{3}-[\d•*x]{2}/gi, '')
    .replace(/\b\d{1,3}\.\d{3}\.\d{3}\b/g, '')
    .replace(/(^|\s)\d{2,3}\s\d{3}\s\d{3}(?=\s|$)/g, ' ')
    .replace(/•+/g, ' ')
    // Remove dates
    .replace(/\d{1,2}\/\d{1,2}(\/\d{2,4})?/g, '')
    // Remove document numbers
    .replace(/\d{5,}/g, '')
    // Normalize asterisks
    .replace(/\*+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  // Take first part before common separators
  const separators = [' - ', ' / ', ' | ', '  '];
  for (const sep of separators) {
    if (merchant.includes(sep)) {
      merchant = merchant.split(sep)[0].trim();
    }
  }

  // Limit length and title case
  merchant = merchant.substring(0, 50).trim();
  
  if (merchant.length > 0) {
    merchant = merchant
      .split(' ')
      .filter(w => w.length > 0)
      .map(w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
      .join(' ');
  }

  return merchant || description.substring(0, 50).trim();
}

/**
 * Histórico do próprio usuário vence palavra-chave; sem nenhum dos dois,
 * fica sem categoria.
 */
export function suggestCategory(
  description: string,
  merchant: string,
  userCategories: UserCategory[],
  historicalMerchants: Record<string, string>
): CategorySuggestion {
  const searchText = `${description} ${merchant}`;

  // First, check historical data
  const merchantLower = merchant.toLowerCase();
  if (historicalMerchants[merchantLower]) {
    const catId = historicalMerchants[merchantLower];
    const cat = userCategories.find(c => c.id === catId);
    if (cat) {
      return { id: catId, name: cat.name, confidence: 'high' };
    }
  }

  // Then, check keyword patterns
  const categoryName = matchCategoryKeyword(searchText);
  if (categoryName) {
    const byName = (name: string) =>
      userCategories.find(c => normalizeText(c.name) === normalizeText(name));
    const fallback = CATEGORY_FALLBACK[categoryName];
    const cat = byName(categoryName) ?? (fallback ? byName(fallback) : undefined);
    if (cat) {
      return { id: cat.id, name: cat.name, confidence: 'medium' };
    }
    return { id: null, name: categoryName, confidence: 'medium' };
  }

  return { id: null, name: 'Sem categoria', confidence: 'low' };
}
