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
  | 'investment'   // Aplicação (aporte) - vira money_movements (kind investment)
  | 'redemption'   // Resgate de aplicação - vira money_movements (kind redemption)
  | 'yield'        // Rendimento de aplicação - vira money_movements (kind yield)
  | 'refund'       // Estorno ou prêmio de aposta - money_movements (kind refund), abate o gasto
  | 'transfer'     // Transferência - REVISAR
  | 'government'   // Repasse governamental - NÃO IMPORTAR
  | 'card_payment' // Pagamento de fatura - NÃO IMPORTAR
  | 'ignore';      // Saldo, total - NÃO IMPORTAR
