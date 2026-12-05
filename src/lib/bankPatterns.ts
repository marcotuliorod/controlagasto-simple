/**
 * Classificação que o servidor atribui a cada transação importada.
 *
 * As regras que produzem esse valor (bancos, padrões, categorias) vivem em
 * `supabase/functions/_shared/transactionClassification.ts`, que é a fonte
 * única. Este arquivo guardava uma segunda cópia, mais rica e nunca executada;
 * o app só usava o tipo, então é só o tipo que fica.
 */
export type TransactionClassification =
  | 'expense'      // Despesa real - IMPORTAR
  | 'income'       // Receita - NÃO IMPORTAR
  | 'investment'   // Aplicação/Resgate - NÃO IMPORTAR
  | 'transfer'     // Transferência - REVISAR
  | 'government'   // Repasse governamental - NÃO IMPORTAR
  | 'ignore';      // Saldo, total - NÃO IMPORTAR
