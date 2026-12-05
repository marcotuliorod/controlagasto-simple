import React, { useState, useMemo } from "react";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Checkbox } from "@/components/ui/checkbox";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { AlertTriangle, CheckCircle2, HelpCircle, Banknote, TrendingUp, Building2, ArrowRightLeft } from "lucide-react";
import { formatBRL } from "@/lib/currencyUtils";
import { format, parseISO } from "date-fns";
import { ptBR } from "date-fns/locale";
import type { ClassifiedTransaction } from "@/hooks/useImportTransactions";
import type { TransactionClassification } from "@/lib/bankPatterns";
import { movementKind } from "@/lib/importSelection";
import { formatDateBR } from "@/lib/formatters";
import { ListRow, SegmentedControl } from "@/components/ios";

interface TransactionFilterTabsProps {
  transactions: ClassifiedTransaction[];
  categories: Array<{ id: string; name: string; icon: string; color: string }>;
  onTransactionsChange: (transactions: ClassifiedTransaction[]) => void;
  onOpenTransferReview: () => void;
}

export function TransactionFilterTabs({
  transactions,
  categories,
  onTransactionsChange,
  onOpenTransferReview
}: TransactionFilterTabsProps) {
  // Group transactions by classification
  const grouped = useMemo(() => {
    const expenses = transactions.filter(t => t.classification === 'expense' && !t.isDuplicate);
    // Entradas: renda, rendimento, aporte, resgate e estorno, gravados à
    // parte dos gastos.
    const entries = transactions.filter(t => movementKind(t) !== null && !t.isDuplicate);
    // O que não entra: pagamento de fatura, repasse, saldo.
    const notImported = transactions.filter(t =>
      ['government', 'ignore', 'card_payment'].includes(t.classification || '') && !t.isDuplicate
    );
    const needsReview = transactions.filter(t => t.classification === 'transfer' && !t.isDuplicate);
    const duplicates = transactions.filter(t => t.isDuplicate);

    return { expenses, entries, notImported, needsReview, duplicates };
  }, [transactions]);

  // Com transferência pendente, a revisão abre direto em Revisar (UX, M4).
  const [activeTab, setActiveTab] = useState<Tab>(() =>
    grouped.needsReview.length > 0 ? "review" : "expenses",
  );

  // O que espera decisão: transferência pendente e possível duplicata.
  // Pagamento de fatura e saldo não contam: a explicação fica na seção.
  const pending = grouped.needsReview.length + grouped.duplicates.length;

  const selectedExpenses = grouped.expenses.filter(t => t.selected !== false).length;
  const totalAmount = grouped.expenses
    .filter(t => t.selected !== false)
    .reduce((sum, t) => sum + t.amount, 0);

  const handleSelectExpense = (originalRow: number) => {
    const updated = transactions.map(t => 
      t.originalRow === originalRow 
        ? { ...t, selected: t.selected === false } 
        : t
    );
    onTransactionsChange(updated);
  };

  const selectedEntries = grouped.entries.filter(t => t.selected === true);
  const entriesAmount = selectedEntries.reduce((sum, t) => sum + t.amount, 0);

  const handleSelectAllExpenses = (selected: boolean) => {
    const updated = transactions.map(t => 
      t.classification === 'expense' && !t.isDuplicate
        ? { ...t, selected }
        : t
    );
    onTransactionsChange(updated);
  };

  const handleCategoryChange = (originalRow: number, categoryId: string) => {
    const category = categories.find(c => c.id === categoryId);
    const updated = transactions.map(t => 
      t.originalRow === originalRow
        ? { 
            ...t, 
            categoryId,
            suggestedCategory: category 
              ? { id: categoryId, name: category.name, confidence: 'high' as const }
              : t.suggestedCategory
          }
        : t
    );
    onTransactionsChange(updated);
  };

  const getClassificationIcon = (classification: string) => {
    switch (classification) {
      case 'card_payment': return <ArrowRightLeft className="h-4 w-4 text-muted-foreground" />;
      case 'income': return <Banknote className="h-4 w-4 text-info" />;
      case 'investment':
      case 'redemption':
      case 'yield': return <TrendingUp className="h-4 w-4 text-chart-4" />;
      case 'refund': return <Banknote className="h-4 w-4 text-info" />;
      case 'government': return <Building2 className="h-4 w-4 text-muted-foreground" />;
      case 'transfer': return <ArrowRightLeft className="h-4 w-4 text-warning" />;
      default: return null;
    }
  };

  const getClassificationLabel = (classification: string) => {
    switch (classification) {
      case 'income': return 'Renda';
      case 'card_payment': return 'Pagamento de fatura';
      case 'investment': return 'Aporte';
      case 'redemption': return 'Resgate';
      case 'yield': return 'Rendimento';
      case 'refund': return 'Estorno';
      case 'government': return 'Governo';
      case 'transfer': return 'Transferência';
      case 'ignore': return 'Ignorado';
      default: return classification;
    }
  };

  const entryLabel = (tx: ClassifiedTransaction) =>
    tx.refund
      ? tx.refundPair !== undefined ? 'Estorno da compra' : 'Estorno'
      : getClassificationLabel(tx.classification || '');

  const allExpensesSelected = grouped.expenses.length > 0 && 
    grouped.expenses.every(t => t.selected !== false);

  return (
    <div className="space-y-4">
      {/* Summary Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="p-4 rounded-lg bg-success/10 dark:bg-success/[0.14] border border-success/30">
          <div className="text-2xl font-bold text-success">
            {selectedExpenses}
          </div>
          <div className="text-sm text-success">
            Gastos selecionados
          </div>
          <div className="text-xs text-muted-foreground mt-1">
            {formatBRL(totalAmount)}
          </div>
        </div>

        <div className="p-4 rounded-lg bg-muted/50 border">
          <div className="text-2xl font-bold">{selectedEntries.length}</div>
          <div className="text-sm text-muted-foreground">Entradas selecionadas</div>
          <div className="text-xs text-muted-foreground mt-1">{formatBRL(entriesAmount)}</div>
        </div>

        <div className="p-4 rounded-lg bg-warning/10 dark:bg-warning/[0.14] border border-warning/30">
          <div className="text-2xl font-bold text-warning">
            {grouped.needsReview.length}
          </div>
          <div className="text-sm text-warning">
            Precisam revisão
          </div>
        </div>

        <div className="p-4 rounded-lg bg-destructive/10 dark:bg-destructive/[0.14] border border-destructive/30">
          <div className="text-2xl font-bold text-destructive">
            {grouped.duplicates.length}
          </div>
          <div className="text-sm text-destructive">
            Duplicados
          </div>
        </div>
      </div>

      {/* Três segmentos sem badge: cabem em 360 pt (UX, revisão do PR 104).
          Duplicados virou seção de Revisar. */}
      <SegmentedControl<Tab>
        label="Transações do arquivo"
        value={activeTab}
        onChange={setActiveTab}
        options={[
          { value: "expenses", label: `Gastos · ${grouped.expenses.length}` },
          { value: "entries", label: `Entradas · ${grouped.entries.length}` },
          { value: "review", label: `Revisar · ${pending}` },
        ]}
      />

      {activeTab === "expenses" && (
        <div role="tabpanel" aria-label="Gastos">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm text-muted-foreground">
              O que conta como gasto do ciclo
            </p>
            <Button 
              variant="outline" 
              size="sm"
              onClick={() => handleSelectAllExpenses(!allExpensesSelected)}
            >
              {allExpensesSelected ? 'Desmarcar todas' : 'Selecionar todas'}
            </Button>
          </div>
          
          <TransactionTable
            transactions={grouped.expenses}
            categories={categories}
            showCheckbox
            onSelectRow={handleSelectExpense}
            onCategoryChange={handleCategoryChange}
          />
        </div>
      )}

      {activeTab === "entries" && (
        <div role="tabpanel" aria-label="Entradas">
          <p className="text-sm text-muted-foreground mb-4">
            Renda, aportes e estornos. Não contam como gasto: servem para mostrar quanto entrou e quanto sobrou. Estorno sem a compra no arquivo abate o gasto do ciclo.
          </p>
          <RowList empty="Nenhuma entrada neste arquivo">
            {grouped.entries.map((tx) => (
              <ListRow
                key={tx.originalRow}
                leading={
                  <Checkbox
                    checked={tx.selected === true}
                    onCheckedChange={() => handleSelectExpense(tx.originalRow!)}
                    aria-label={`Importar ${tx.merchant}`}
                  />
                }
                title={tx.merchant || tx.description}
                subtitle={`${entryLabel(tx)} · ${formatDateBR(tx.date)}`}
                value={formatBRL(tx.amount)}
              />
            ))}
          </RowList>
        </div>
      )}

      {activeTab === "review" && (
        <div role="tabpanel" aria-label="Revisar" className="space-y-6">
          <section className="space-y-3">
            <h3 className="text-[15px] font-semibold">Transferências</h3>
            <p className="text-sm text-muted-foreground">
              Podem ser gasto ou dinheiro passando entre contas suas. Ficam de fora até você decidir.
            </p>
            {grouped.needsReview.length > 0 && (
              <Button variant="tinted" className="h-auto min-h-[var(--control-h)] w-full whitespace-normal py-2" onClick={onOpenTransferReview}>
                Revisar transferências
              </Button>
            )}
            <RowList empty="Nenhuma transferência para revisar">
              {grouped.needsReview.map((tx, idx) => (
                <ListRow
                  key={tx.originalRow ?? idx}
                  leading={<ArrowRightLeft className="h-4 w-4 shrink-0 text-warning" aria-hidden="true" />}
                  title={tx.merchant || tx.description}
                  subtitle={`Pendente · ${formatDateBR(tx.date)}`}
                  value={formatBRL(tx.amount)}
                />
              ))}
            </RowList>
          </section>

          {grouped.duplicates.length > 0 && (
            <section className="space-y-3">
              <h3 className="text-[15px] font-semibold">Possíveis duplicatas</h3>
              <p className="text-sm text-muted-foreground">
                Parecem já estar no app. Ficam de fora.
              </p>
              <RowList>
                {grouped.duplicates.map((tx, idx) => (
                  <ListRow
                    key={tx.originalRow ?? idx}
                    leading={<AlertTriangle className="h-4 w-4 shrink-0 text-destructive" aria-hidden="true" />}
                    title={tx.merchant || tx.description}
                    subtitle={formatDateBR(tx.date)}
                    value={formatBRL(tx.amount)}
                  />
                ))}
              </RowList>
            </section>
          )}

          {grouped.notImported.length > 0 && (
            <section className="space-y-3">
              <h3 className="text-[15px] font-semibold">Não entram na conta</h3>
              <p className="text-sm text-muted-foreground">
                Pagamento de fatura (os gastos vêm da própria fatura), saldos e repasses.
              </p>
              <RowList>
                {grouped.notImported.map((tx, idx) => (
                  <ListRow
                    key={tx.originalRow ?? idx}
                    leading={<span className="shrink-0" aria-hidden="true">{getClassificationIcon(tx.classification || '')}</span>}
                    title={tx.merchant || tx.description}
                    subtitle={`${getClassificationLabel(tx.classification || '')} · ${formatDateBR(tx.date)}`}
                    value={formatBRL(tx.amount)}
                  />
                ))}
              </RowList>
            </section>
          )}
        </div>
      )}

      {pending > 0 && (
        <p className="text-[13px] leading-[18px] text-muted-foreground">
          {pending === 1
            ? "1 item fica de fora até você decidir."
            : `${pending} itens ficam de fora até você decidir.`}
        </p>
      )}
    </div>
  );
}

type Tab = "expenses" | "entries" | "review";

/** Lista agrupada no lugar das tabelas: no celular a 3ª coluna cortava. */
function RowList({ children, empty }: { children: React.ReactNode; empty?: string }) {
  const items = React.Children.toArray(children);
  if (items.length === 0) {
    return empty ? <p className="py-6 text-center text-sm text-muted-foreground">{empty}</p> : null;
  }
  return (
    <div className="flex flex-col overflow-hidden rounded-lg border [&>*+*]:border-t-[0.5px] [&>*+*]:border-border">
      {items}
    </div>
  );
}

// Sub-component for expense table
function TransactionTable({
  transactions,
  categories,
  showCheckbox,
  onSelectRow,
  onCategoryChange
}: {
  transactions: ClassifiedTransaction[];
  categories: Array<{ id: string; name: string; icon: string; color: string }>;
  showCheckbox?: boolean;
  onSelectRow?: (originalRow: number) => void;
  onCategoryChange?: (originalRow: number, categoryId: string) => void;
}) {
  const getConfidenceIcon = (confidence?: 'high' | 'medium' | 'low') => {
    switch (confidence) {
      case 'high':
        return <CheckCircle2 className="h-4 w-4 text-success" />;
      case 'medium':
        return <HelpCircle className="h-4 w-4 text-warning" />;
      default:
        return <HelpCircle className="h-4 w-4 text-muted-foreground" />;
    }
  };

  return (
    <div className="border rounded-lg overflow-hidden">
      <div className="overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              {showCheckbox && <TableHead className="w-12"></TableHead>}
              <TableHead>Data</TableHead>
              <TableHead>Descrição</TableHead>
              <TableHead className="text-right">Valor</TableHead>
              <TableHead>Categoria</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {transactions.length === 0 ? (
              <TableRow>
                <TableCell colSpan={showCheckbox ? 5 : 4} className="text-center py-8 text-muted-foreground">
                  Nenhuma transação encontrada
                </TableCell>
              </TableRow>
            ) : (
              transactions.map((tx, idx) => (
                <TableRow key={idx}>
                  {showCheckbox && (
                    <TableCell>
                      <Checkbox
                        checked={tx.selected !== false}
                        onCheckedChange={() => onSelectRow?.(tx.originalRow || idx)}
                        aria-label={`Selecionar ${tx.merchant}`}
                      />
                    </TableCell>
                  )}
                  <TableCell className="whitespace-nowrap">
                    {format(parseISO(tx.date), 'dd/MM/yyyy', { locale: ptBR })}
                  </TableCell>
                  <TableCell>
                    <div className="max-w-[200px]">
                      <p className="font-medium truncate">
                        {tx.merchant}
                        {tx.installment && (
                          <span className="ml-2 text-xs font-normal text-muted-foreground">
                            parcela {tx.installment.number}/{tx.installment.total}
                          </span>
                        )}
                        {tx.refundPair !== undefined && (
                          <span className="ml-2 text-xs font-normal text-muted-foreground">estornada</span>
                        )}
                      </p>
                      {tx.description !== tx.merchant && (
                        <p className="text-xs text-muted-foreground truncate">
                          {tx.description}
                        </p>
                      )}
                    </div>
                  </TableCell>
                  <TableCell className="text-right font-mono whitespace-nowrap">
                    {formatBRL(tx.amount)}
                  </TableCell>
                  <TableCell>
                    <div className="flex items-center gap-2">
                      <Select
                        value={tx.categoryId || tx.suggestedCategory?.id || 'none'}
                        onValueChange={(val) => onCategoryChange?.(tx.originalRow || idx, val)}
                      >
                        <SelectTrigger className="w-36">
                          <SelectValue placeholder="Categoria" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="none">Sem categoria</SelectItem>
                          {categories.map(cat => (
                            <SelectItem key={cat.id} value={cat.id}>
                              <span className="flex items-center gap-2">
                                <span>{cat.icon}</span>
                                <span>{cat.name}</span>
                              </span>
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      {tx.suggestedCategory && getConfidenceIcon(tx.suggestedCategory.confidence)}
                    </div>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
