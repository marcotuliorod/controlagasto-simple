import { useState, useMemo } from "react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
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
  const [activeTab, setActiveTab] = useState(() => (grouped.needsReview.length > 0 ? "review" : "expenses"));

  const refundPairs = transactions.filter(t => t.refund && t.refundPair !== undefined).length;
  const leftOut = [
    grouped.notImported.length > 0 &&
      `${grouped.notImported.length} ${grouped.notImported.length === 1 ? "linha" : "linhas"} que não são gasto nem entrada (pagamento de fatura, saldo, repasse)`,
    grouped.duplicates.length > 0 &&
      `${grouped.duplicates.length} ${grouped.duplicates.length === 1 ? "possível duplicata" : "possíveis duplicatas"}`,
    refundPairs > 0 &&
      `${refundPairs} ${refundPairs === 1 ? "compra estornada" : "compras estornadas"} na própria fatura`,
  ].filter(Boolean) as string[];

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

      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList className="grid w-full grid-cols-4">
          <TabsTrigger value="expenses" className="gap-1">
            Gastos
            <Badge variant="outline" className="ml-1">{grouped.expenses.length}</Badge>
          </TabsTrigger>
          <TabsTrigger value="entries" className="gap-1">
            Entradas
            <Badge variant="outline" className="ml-1">{grouped.entries.length}</Badge>
          </TabsTrigger>
          <TabsTrigger value="review" className="gap-1">
            Revisar
            <Badge variant="outline" className="ml-1">{grouped.needsReview.length + grouped.notImported.length}</Badge>
          </TabsTrigger>
          <TabsTrigger value="duplicates" className="gap-1">
            Duplicados
            <Badge variant="outline" className="ml-1">{grouped.duplicates.length}</Badge>
          </TabsTrigger>
        </TabsList>

        <TabsContent value="expenses" className="mt-4">
          <div className="flex items-center justify-between mb-4">
            <p className="text-sm text-muted-foreground">
              O que conta como gasto do ciclo
            </p>
            <Button 
              variant="outline" 
              size="sm"
              onClick={() => handleSelectAllExpenses(!allExpensesSelected)}
            >
              {allExpensesSelected ? 'Desmarcar Todas' : 'Selecionar Todas'}
            </Button>
          </div>
          
          <TransactionTable
            transactions={grouped.expenses}
            categories={categories}
            showCheckbox
            onSelectRow={handleSelectExpense}
            onCategoryChange={handleCategoryChange}
          />
        </TabsContent>

        <TabsContent value="entries" className="mt-4">
          <p className="text-sm text-muted-foreground mb-4">
            Renda, aportes e estornos. Não contam como gasto: servem para mostrar quanto entrou e quanto sobrou. Estorno sem a compra no arquivo abate o gasto do ciclo.
          </p>

          <div className="border rounded-lg overflow-hidden">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-12"><span className="sr-only">Importar</span></TableHead>
                  <TableHead>Tipo</TableHead>
                  <TableHead>Data</TableHead>
                  <TableHead>Descrição</TableHead>
                  <TableHead className="text-right">Valor</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {grouped.entries.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={5} className="text-center py-8 text-muted-foreground">
                      Nenhuma entrada neste arquivo
                    </TableCell>
                  </TableRow>
                ) : (
                  grouped.entries.map((tx) => (
                    <TableRow key={tx.originalRow}>
                      <TableCell>
                        <Checkbox
                          checked={tx.selected === true}
                          onCheckedChange={() => handleSelectExpense(tx.originalRow!)}
                          aria-label={`Importar ${tx.merchant}`}
                        />
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center gap-2">
                          {getClassificationIcon(tx.classification || '')}
                          <span className="text-sm">
                            {tx.refund
                              ? tx.refundPair !== undefined ? 'Estorno da compra' : 'Estorno'
                              : getClassificationLabel(tx.classification || '')}
                          </span>
                        </div>
                      </TableCell>
                      <TableCell className="whitespace-nowrap">
                        {format(parseISO(tx.date), 'dd/MM/yyyy', { locale: ptBR })}
                      </TableCell>
                      <TableCell>
                        <p className="truncate max-w-[200px]">{tx.description}</p>
                      </TableCell>
                      <TableCell className="text-right font-mono">
                        {formatBRL(tx.amount)}
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
        </TabsContent>

        <TabsContent value="review" className="mt-4">
          <div className="flex items-center justify-between mb-4">
            <p className="text-sm text-muted-foreground">
              Transferências que podem ser despesas ou movimentações internas
            </p>
            {grouped.needsReview.length > 0 && (
              <Button onClick={onOpenTransferReview}>
                Revisar Transferências
              </Button>
            )}
          </div>
          
          <div className="border rounded-lg overflow-hidden">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Data</TableHead>
                  <TableHead>Descrição</TableHead>
                  <TableHead className="text-right">Valor</TableHead>
                  <TableHead>Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {grouped.needsReview.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={4} className="text-center py-8 text-muted-foreground">
                      Nenhuma transferência para revisar
                    </TableCell>
                  </TableRow>
                ) : (
                  grouped.needsReview.map((tx, idx) => (
                    <TableRow key={idx} className="bg-warning/10 dark:bg-warning/[0.14]">
                      <TableCell className="whitespace-nowrap">
                        {format(parseISO(tx.date), 'dd/MM/yyyy', { locale: ptBR })}
                      </TableCell>
                      <TableCell>
                        <p className="font-medium">{tx.merchant}</p>
                        <p className="text-xs text-muted-foreground truncate max-w-[200px]">
                          {tx.description}
                        </p>
                      </TableCell>
                      <TableCell className="text-right font-mono">
                        {formatBRL(tx.amount)}
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline" className="text-warning">
                          <ArrowRightLeft className="h-3 w-3 mr-1" />
                          Pendente
                        </Badge>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
          {grouped.notImported.length > 0 && (
            <div className="mt-6 space-y-2">
              <p className="text-sm text-muted-foreground">
                Não entram na conta: pagamento de fatura (os gastos vêm da própria fatura), saldos e repasses.
              </p>
              <div className="border rounded-lg overflow-hidden">
                <Table>
                  <TableBody>
                    {grouped.notImported.map((tx) => (
                      <TableRow key={tx.originalRow} className="bg-muted/30">
                        <TableCell>
                          <div className="flex items-center gap-2">
                            {getClassificationIcon(tx.classification || '')}
                            <span className="text-sm">{getClassificationLabel(tx.classification || '')}</span>
                          </div>
                        </TableCell>
                        <TableCell className="whitespace-nowrap">
                          {format(parseISO(tx.date), 'dd/MM/yyyy', { locale: ptBR })}
                        </TableCell>
                        <TableCell>
                          <p className="truncate max-w-[200px]">{tx.description}</p>
                        </TableCell>
                        <TableCell className="text-right font-mono">{formatBRL(tx.amount)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </div>
          )}
        </TabsContent>

        <TabsContent value="duplicates" className="mt-4">
          <p className="text-sm text-muted-foreground mb-4">
            Transações que podem já existir no sistema
          </p>
          
          <div className="border rounded-lg overflow-hidden">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Data</TableHead>
                  <TableHead>Descrição</TableHead>
                  <TableHead className="text-right">Valor</TableHead>
                  <TableHead>Motivo</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {grouped.duplicates.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={4} className="text-center py-8 text-muted-foreground">
                      Nenhuma duplicata encontrada
                    </TableCell>
                  </TableRow>
                ) : (
                  grouped.duplicates.map((tx, idx) => (
                    <TableRow key={idx} className="bg-destructive/10 dark:bg-destructive/[0.14]">
                      <TableCell className="whitespace-nowrap">
                        {format(parseISO(tx.date), 'dd/MM/yyyy', { locale: ptBR })}
                      </TableCell>
                      <TableCell>
                        <p className="font-medium">{tx.merchant}</p>
                      </TableCell>
                      <TableCell className="text-right font-mono">
                        {formatBRL(tx.amount)}
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center gap-1 text-destructive">
                          <AlertTriangle className="h-3 w-3" />
                          <span className="text-xs">{tx.duplicateReason}</span>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
        </TabsContent>
      </Tabs>

      {leftOut.length > 0 && (
        <p className="text-[13px] leading-[18px] text-muted-foreground">
          Ficam de fora: {leftOut.join("; ")}. Veja em Revisar e Duplicados.
        </p>
      )}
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
