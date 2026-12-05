/**
 * Classificação que o servidor atribui a cada transação importada.
 *
 * As regras que produzem esse valor (bancos, padrões, categorias) vivem em
 * `supabase/functions/_shared/transactionClassification.ts`, que é a fonte
 * única. Este arquivo guardava uma segunda cópia, mais rica e nunca executada;
 * o app só usava o tipo, então é só o tipo que fica.
 */
export type TransactionClassification =
  | 'expense'      // Gasto - vira linha em expenses
  | 'income'       // Renda - vira money_movements (kind income)
  | 'investment'   // Aplicação/resgate - vira money_movements (kind investment)
  | 'transfer'     // Transferência - REVISAR
  | 'government'   // Repasse governamental - NÃO IMPORTAR
  | 'card_payment' // Pagamento de fatura - NÃO IMPORTAR
  | 'ignore';      // Saldo, total - NÃO IMPORTAR
