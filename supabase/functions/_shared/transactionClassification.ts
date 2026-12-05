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
  | 'investment'   // Aplicação/Resgate - NÃO IMPORTAR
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
  // Fatura Nubank: "Pagamento em 30 JUN" é o crédito do pagamento anterior.
  /^pagamento\s+em\s+\d{1,2}\b/i,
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
  government: [
    /repasse/i,
    /fpe\/fpm/i,
    /fpe\s*\/?\s*fpm/i,
    /deb\.?\s*distribui[çc][ãa]o/i,
    /distribui[çc][ãa]o\s*estadual/i,
    /icms.*recebimento/i,
    /recebimento\s*de\s*icms/i,
    /sispag\s*sal[áa]rios/i,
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

  // 3. Investments (can be debit or credit)
  if (AUTO_EXCLUDE_PATTERNS.investment.some(p => p.test(description))) {
    return 'investment';
  }
  
  // 3. Government operations
  if (AUTO_EXCLUDE_PATTERNS.government.some(p => p.test(description))) {
    return 'government';
  }
  
  // 4. Explicit income patterns
  if (AUTO_EXCLUDE_PATTERNS.income.some(p => p.test(description))) {
    return 'income';
  }
  
  // 5. Credits are generally income (not expenses)
  if (type === 'credit') {
    return 'income';
  }
  
  // 6. Check for transfer patterns (needs review)
  if (TRANSFER_PATTERNS.some(p => p.test(description))) {
    return 'transfer';
  }
  
  // 7. Check for explicit expense patterns
  if (EXPENSE_PATTERNS.some(p => p.test(description))) {
    return 'expense';
  }
  
  // 8. Default: if it's a debit, probably an expense
  if (type === 'debit') {
    return 'expense';
  }
  
  return 'ignore';
}

// Palavras-chave por nome de categoria padrão; casam com as categorias do
// usuário pelo nome.
export const CATEGORY_KEYWORDS: Record<string, string[]> = {
  'Alimentação': ['ifood', 'uber eats', 'rappi', 'restaurante', 'lanchonete', 'padaria', 'supermercado', 'mercado', 'açougue', 'hortifruti', 'pizza', 'burger', 'mcdonald', 'subway', 'starbucks', 'café', 'bar', 'pub'],
  'Transporte': ['uber', '99', 'cabify', 'lyft', 'taxi', 'posto', 'combustivel', 'combustível', 'estacionamento', 'pedágio', 'pedagio', 'onibus', 'ônibus', 'metro', 'metrô', 'trem', 'bike', 'patinete'],
  'Moradia': ['aluguel', 'condomínio', 'condominio', 'iptu', 'luz', 'energia', 'enel', 'cpfl', 'cemig', 'celesc', 'água', 'agua', 'sabesp', 'compesa', 'gás', 'gas', 'comgas', 'internet', 'vivo', 'claro', 'tim', 'oi', 'net'],
  'Saúde': ['farmacia', 'farmácia', 'drogaria', 'hospital', 'clinica', 'clínica', 'médico', 'medico', 'consulta', 'exame', 'laboratorio', 'laboratório', 'dentista', 'psicólogo', 'psicologo', 'fisioterapia', 'academia', 'gym'],
  'Educação': ['escola', 'faculdade', 'universidade', 'curso', 'udemy', 'coursera', 'alura', 'livro', 'livraria', 'papelaria', 'material escolar'],
  'Lazer': ['cinema', 'teatro', 'show', 'ingresso', 'netflix', 'spotify', 'amazon prime', 'disney', 'hbo', 'globoplay', 'youtube', 'twitch', 'steam', 'playstation', 'xbox', 'nintendo', 'jogo', 'game'],
  'Compras': ['amazon', 'mercado livre', 'magalu', 'magazine luiza', 'americanas', 'shopee', 'aliexpress', 'shein', 'renner', 'c&a', 'riachuelo', 'zara', 'h&m', 'nike', 'adidas'],
  'Serviços': ['assinatura', 'mensalidade', 'anuidade', 'seguro', 'banco', 'tarifa', 'iof', 'juros'],
};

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
    .replace(/^\+?\s*transfer[êe]ncia\s*(enviada|recebida)?/i, '')
    .replace(/^pagamentos?\s*diversos/i, '')
    .replace(/^sispag\s*/i, '')
    .replace(/^deb\s*aut\s*/i, '')
    .replace(/^compra\s+(cart[ãa]o|d[ée]bito|cr[ée]dito)\s*/i, '')
    .replace(/^pix\s*(enviado|recebido)?\s*/i, '')
    .replace(/^ted\s*(enviado|recebido)?\s*/i, '')
    .replace(/^doc\s*(enviado|recebido)?\s*/i, '')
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
  const searchText = `${description} ${merchant}`.toLowerCase();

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
  for (const [categoryName, keywords] of Object.entries(CATEGORY_KEYWORDS)) {
    if (keywords.some(kw => searchText.includes(kw.toLowerCase()))) {
      const cat = userCategories.find(c => c.name.toLowerCase() === categoryName.toLowerCase());
      if (cat) {
        return { id: cat.id, name: cat.name, confidence: 'medium' };
      }
      return { id: null, name: categoryName, confidence: 'medium' };
    }
  }

  return { id: null, name: 'Sem categoria', confidence: 'low' };
}
