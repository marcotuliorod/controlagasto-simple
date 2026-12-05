import { useState, useEffect, useMemo, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { useVirtualizer } from "@tanstack/react-virtual";
import { supabase } from "@/integrations/supabase/client";
import { getSessionUser } from "@/lib/sessionUser";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Download, TrendingDown, FileSpreadsheet, Calendar, Info } from "lucide-react";
import { toast } from "sonner";
import { BarChart, Bar, PieChart, Pie, Cell, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from "recharts";
import { exportToXLSX } from "@/lib/exportUtils";
import { useBillingCycle } from "@/hooks/useBillingCycle";
import { format, parseISO, subDays } from "date-fns";
import { ptBR } from "date-fns/locale";
import { Tooltip as UITooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/EmptyState";
import { devLog } from "@/lib/logger";
import { FirstVisitTip } from "@/components/FirstVisitTip";
import { formatBRL } from "@/lib/currencyUtils";
import { formatDateBR, todayISO } from "@/lib/formatters";

interface ExpenseData {
  id: string;
  amount: number;
  date: string;
  merchant: string;
  payment_method: string | null;
  notes: string | null;
  category: {
    id: string;
    name: string;
    icon: string;
  };
}

const COLORS = [1, 2, 3, 4, 5, 6].map((n) => `hsl(var(--chart-${n}))`);

/**
 * Envolve o botão de ciclo num tooltip — e some do caminho quando `enabled` é
 * falso (ciclo padrão não tem intervalo próprio a explicar, e o botão está
 * desabilitado, logo sem pointer-events).
 */
function CycleTooltip({
  enabled,
  label,
  children,
}: {
  enabled: boolean;
  label: React.ReactNode;
  children: React.ReactElement;
}) {
  if (!enabled) return children;

  return (
    <TooltipProvider>
      <UITooltip>
        <TooltipTrigger asChild>{children}</TooltipTrigger>
        <TooltipContent>{label}</TooltipContent>
      </UITooltip>
    </TooltipProvider>
  );
}

export default function Reports() {
  const navigate = useNavigate();
  const { getCurrentCycle, hasCustomCycle, cycleDay } = useBillingCycle();
  const listParentRef = useRef<HTMLDivElement>(null);
  const [isLoading, setIsLoading] = useState(true);
  /*
   * O período inicial é o CICLO atual, não o mês civil: o app inteiro conta
   * por ciclo (dashboard, metas), e abrir o relatório no dia 1 fazia o total
   * daqui divergir do dashboard para quem tem ciclo personalizado.
   * Datas em fuso local (`todayISO`): com `toISOString()`, depois das 21h no
   * Brasil o relatório abria com "amanhã" como data final.
   */
  const [dateFrom, setDateFrom] = useState(() => getCurrentCycle().start);
  const [dateTo, setDateTo] = useState(() => todayISO());
  const cycleStart = getCurrentCycle().start;
  useEffect(() => {
    // O perfil (e com ele o dia do ciclo) chega depois do primeiro render.
    setDateFrom(cycleStart);
  }, [cycleStart]);
  const [expenses, setExpenses] = useState<ExpenseData[]>([]);
  const [filteredExpenses, setFilteredExpenses] = useState<ExpenseData[]>([]);
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const [isExporting, setIsExporting] = useState(false);
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [isExportingXlsx, setIsExportingXlsx] = useState(false);

  useEffect(() => {
    loadData();
  }, [dateFrom, dateTo]);

  useEffect(() => {
    if (selectedCategory) {
      setFilteredExpenses(expenses.filter(e => e.category.id === selectedCategory));
    } else {
      setFilteredExpenses(expenses);
    }
  }, [selectedCategory, expenses]);

  const loadData = async () => {
    setIsLoading(true);
    try {
      const { data: { user } } = await getSessionUser();
      if (!user) return;

      // Calcular intervalo inclusivo-exclusivo (mais robusto)
      const start = dateFrom || new Date(new Date().setDate(1)).toISOString().slice(0, 10);
      const endDate = dateTo ? new Date(dateTo) : new Date();
      endDate.setDate(endDate.getDate() + 1); // próximo dia (exclusivo)
      const endExclusive = endDate.toISOString().slice(0, 10);

      devLog(`🔍 Relatórios: Buscando despesas de ${start} até ${endExclusive} (exclusivo)`);

      // LEFT JOIN para não perder despesas sem categoria, sem limites
      const { data, error } = await supabase
        .from("expenses")
        .select("id, amount, date, merchant, payment_method, notes, category_id, categories:categories!left(id, name, icon)")
        .eq("user_id", user.id)
        .gte("date", start)
        .lt("date", endExclusive)
        .order("date", { ascending: false });

      if (error) {
        console.error("❌ Erro ao buscar despesas:", error);
        throw error;
      }

      devLog(`✅ Relatórios: ${data?.length || 0} despesas encontradas`);

      const formattedData: ExpenseData[] = (data || []).map((exp) => ({
        id: exp.id,
        amount: Number(exp.amount || 0),
        date: exp.date,
        merchant: exp.merchant || "Sem estabelecimento",
        payment_method: exp.payment_method,
        notes: exp.notes,
        category: {
          id: exp.categories?.id || "",
          name: exp.categories?.name || "Outros",
          icon: exp.categories?.icon || "💰",
        },
      }));

      const total = formattedData.reduce((sum, e) => sum + e.amount, 0);
      devLog(`💰 Relatórios: Total calculado ${formatBRL(total)}`);

      setExpenses(formattedData);
      setFilteredExpenses(formattedData);
    } catch (error: unknown) {
      toast.error("Erro ao carregar dados");
      console.error(error);
    } finally {
      setIsLoading(false);
    }
  };

  const kpis = {
    total: filteredExpenses.reduce((sum, e) => sum + e.amount, 0),
    count: filteredExpenses.length,
    average: filteredExpenses.length > 0
      ? filteredExpenses.reduce((sum, e) => sum + e.amount, 0) / filteredExpenses.length
      : 0,
  };

  const categoryData = Object.entries(
    filteredExpenses.reduce((acc, exp) => {
      const cat = exp.category.name;
      acc[cat] = (acc[cat] || 0) + exp.amount;
      return acc;
    }, {} as Record<string, number>)
  )
    .map(([name, value]) => ({ name, value }))
    .sort((a, b) => b.value - a.value);

  // 🚀 OTIMIZAÇÃO: Memoizar cálculo pesado de comparação mensal
  const monthlyComparison = useMemo(() => {
    const currentMonth = new Date().toISOString().slice(0, 7);
    const lastMonth = new Date();
    lastMonth.setMonth(lastMonth.getMonth() - 1);
    const lastMonthStr = lastMonth.toISOString().slice(0, 7);

    const currentData = expenses.filter(e => e.date.startsWith(currentMonth));
    const lastData = expenses.filter(e => e.date.startsWith(lastMonthStr));

    return [
      {
        month: "Mês Anterior",
        total: lastData.reduce((sum, e) => sum + e.amount, 0),
      },
      {
        month: "Mês Atual",
        total: currentData.reduce((sum, e) => sum + e.amount, 0),
      },
    ];
  }, [expenses]);

  // Virtual scrolling for the expense list below — with 1000+ expenses in a
  // period, rendering one unvirtualized <div> per row makes the page janky.
  const rowVirtualizer = useVirtualizer({
    count: filteredExpenses.length,
    getScrollElement: () => listParentRef.current,
    estimateSize: () => 76, // approx. height of one expense row (p-4 + content)
    overscan: 5,
  });

  const handleExport = async (format: 'csv' | 'json') => {
    setIsExporting(true);
    try {
      const { data, error } = await supabase.functions.invoke("export-data", {
        body: { period: { from: dateFrom, to: dateTo } },
      });

      if (error) throw error;

      const content = format === 'csv' ? data.csv : data.json;
      const blob = new Blob([content], {
        type: format === 'csv' ? 'text/csv' : 'application/json',
      });

      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `despesas_${dateFrom}_${dateTo}.${format}`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);

      toast.success(`Exportado com sucesso (${format.toUpperCase()})`);
    } catch (error: unknown) {
      toast.error("Erro ao exportar dados");
      console.error(error);
    } finally {
      setIsExporting(false);
    }
  };

  const handleExportPdf = async () => {
    setIsExportingPdf(true);
    try {
      const { data, error } = await supabase.functions.invoke("export-pdf", {
        body: { startDate: dateFrom, endDate: dateTo },
      });

      if (error) throw error;

      // The edge function now returns base64-encoded PDF
      if (!data.pdf) {
        throw new Error("PDF data not received");
      }

      // Decode base64 to binary
      const binaryString = atob(data.pdf);
      const bytes = new Uint8Array(binaryString.length);
      for (let i = 0; i < binaryString.length; i++) {
        bytes[i] = binaryString.charCodeAt(i);
      }

      // Create blob and download
      const blob = new Blob([bytes], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `despesas_${dateFrom}_${dateTo}.pdf`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);

      toast.success("PDF baixado com sucesso");
    } catch (error: unknown) {
      toast.error("Erro ao gerar PDF");
      console.error(error);
    } finally {
      setIsExportingPdf(false);
    }
  };

  const handleExportXLSX = async () => {
    setIsExportingXlsx(true);
    try {
      const exportData = expenses.map(exp => ({
        date: exp.date,
        merchant: exp.merchant,
        category: exp.category?.name || 'Sem categoria',
        amount: exp.amount,
        payment_method: exp.payment_method || '',
        notes: exp.notes || ''
      }));

      const filename = `despesas_${dateFrom}_${dateTo}`;
      await exportToXLSX(exportData, filename);
      
      toast.success("XLSX exportado com sucesso");
    } catch (error: unknown) {
      toast.error("Erro ao exportar XLSX");
      console.error(error);
    } finally {
      setIsExportingXlsx(false);
    }
  };

  return (
    <div className="min-h-screen p-4 md:p-6">
      <div className="max-w-7xl mx-auto space-y-6">
        {/* flex-wrap: no celular os 4 botões de exportação não cabiam ao lado
            do título e JSON/PDF ficavam fora da tela, sem como alcançar. */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <TrendingDown className="w-8 h-8 text-primary" aria-hidden="true" />
            <h1 className="text-2xl md:text-3xl font-medium">Relatórios Avançados</h1>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              onClick={() => handleExport('csv')}
              disabled={isExporting}
            >
              <Download className="h-4 w-4 mr-2" />
              CSV
            </Button>
            <Button
              variant="outline"
              onClick={handleExportXLSX}
              disabled={isExportingXlsx}
            >
              <FileSpreadsheet className="h-4 w-4 mr-2" />
              XLSX
            </Button>
            <Button
              variant="outline"
              onClick={() => handleExport('json')}
              disabled={isExporting}
            >
              <Download className="h-4 w-4 mr-2" />
              JSON
            </Button>
            <Button
              variant="outline"
              onClick={handleExportPdf}
              disabled={isExportingPdf}
            >
              <Download className="h-4 w-4 mr-2" />
              PDF
            </Button>
          </div>
        </div>

        <Card className="p-6">
          <div className="space-y-4">
            {/*
              * O gatilho do tooltip é o BOTÃO, não o ícone. O ícone estava
              * dentro dele como TooltipTrigger, mas a classe base do Button traz
              * `[&_svg]:pointer-events-none` — nenhum <svg> ali recebe hover, e o
              * tooltip nunca abria para ninguém.
              */}
            <CycleTooltip
              enabled={hasCustomCycle}
              label={
                <p>
                  Seu ciclo: {format(parseISO(getCurrentCycle().start), 'dd/MM', { locale: ptBR })} -{' '}
                  {format(subDays(parseISO(getCurrentCycle().end), 1), 'dd/MM', { locale: ptBR })}
                </p>
              }
            >
              <Button
                variant={hasCustomCycle ? "default" : "outline"}
                onClick={() => {
                  if (hasCustomCycle) {
                    const { start, end } = getCurrentCycle();
                    setDateFrom(start);
                    // Fim do ciclo, mas nunca depois de hoje: o campo tem
                    // max=hoje e aceitava ficar com um valor fora do próprio limite.
                    const cycleLast = format(subDays(parseISO(end), 1), 'yyyy-MM-dd');
                    const today = todayISO();
                    setDateTo(cycleLast < today ? cycleLast : today);
                    toast.info(`Ciclo personalizado aplicado (dia ${cycleDay})`);
                  }
                }}
                disabled={!hasCustomCycle}
                className="w-full md:w-auto"
              >
                <Calendar className="mr-2 h-4 w-4" />
                {hasCustomCycle ? `Ciclo Atual (dia ${cycleDay})` : 'Ciclo Mensal (padrão)'}
                {hasCustomCycle && <Info className="ml-2 h-4 w-4" />}
              </Button>
            </CycleTooltip>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/*
                * htmlFor/id são o que liga rótulo e campo. Sem eles o leitor de
                * tela anuncia dois campos de data sem nome, e clicar no rótulo
                * não foca o campo. Era também o motivo de `getByLabel(/data
                * inicial/i)` não achar nada no teste de export.
                */}
              <div className="space-y-2">
                <Label htmlFor="report-date-from">Data Inicial</Label>
                <Input
                  id="report-date-from"
                  type="date"
                  value={dateFrom}
                  onChange={(e) => setDateFrom(e.target.value)}
                  max={dateTo}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="report-date-to">Data Final</Label>
                <Input
                  id="report-date-to"
                  type="date"
                  value={dateTo}
                  onChange={(e) => setDateTo(e.target.value)}
                  min={dateFrom}
                  max={todayISO()}
                />
              </div>
            </div>
          </div>
        </Card>

        {isLoading ? (
          <>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {[1, 2, 3].map((i) => (
                <Card key={i} className="p-6">
                  <Skeleton className="h-4 w-32 mb-4" />
                  <Skeleton className="h-10 w-full" />
                </Card>
              ))}
            </div>
            
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {[1, 2].map((i) => (
                <Card key={i} className="p-6">
                  <Skeleton className="h-6 w-48 mb-4" />
                  <Skeleton className="h-[300px] w-full" />
                </Card>
              ))}
            </div>

            <Card className="p-6">
              <Skeleton className="h-6 w-48 mb-4" />
              <div className="space-y-3">
                {[1, 2, 3].map((i) => (
                  <Skeleton key={i} className="h-20 w-full" />
                ))}
              </div>
            </Card>
          </>
        ) : expenses.length === 0 ? (
          <EmptyState
            icon={TrendingDown}
            title="Nenhuma despesa no período"
            description="Ajuste as datas ou adicione despesas para visualizar relatórios detalhados"
            actionLabel="Voltar ao Dashboard"
            onAction={() => navigate("/")}
          />
        ) : (
          <>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <FirstVisitTip
                id="reports-total-card"
                message="Ajuste as datas acima para ver o total, o ticket médio e o detalhamento por categoria de qualquer período."
              >
                <Card className="p-6">
                  <p className="text-sm text-muted-foreground mb-2">Total no Período</p>
                  <p className="text-3xl font-bold text-primary">
                    {formatBRL(kpis.total)}
                  </p>
                </Card>
              </FirstVisitTip>
              <Card className="p-6">
                <p className="text-sm text-muted-foreground mb-2">Ticket Médio</p>
                <p className="text-3xl font-bold text-foreground">
                  {formatBRL(kpis.average)}
                </p>
              </Card>
              <Card className="p-6">
                <p className="text-sm text-muted-foreground mb-2">Nº de Despesas</p>
                <p className="text-3xl font-bold">{kpis.count}</p>
              </Card>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <Card className="p-6">
                <h3 className="text-lg font-semibold mb-4">Comparação Mensal</h3>
                <ResponsiveContainer width="100%" height={300}>
                  <BarChart data={monthlyComparison}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis dataKey="month" />
                    <YAxis />
                    <Tooltip
                      formatter={(value: number) => formatBRL(value)}
                    />
                    <Bar dataKey="total" fill="hsl(var(--chart-1))" />
                  </BarChart>
                </ResponsiveContainer>
              </Card>

              <Card className="p-6">
                <h3 className="text-lg font-semibold mb-4">Por Categoria</h3>
                <ResponsiveContainer width="100%" height={300}>
                  <PieChart>
                    <Pie
                      data={categoryData}
                      cx="50%"
                      cy="50%"
                      labelLine={false}
                      label={({ name, percent }) =>
                        `${name}: ${(percent * 100).toFixed(0)}%`
                      }
                      outerRadius={80}
                      fill="hsl(var(--chart-1))"
                      dataKey="value"
                      onClick={(data) => {
                        const cat = filteredExpenses.find(
                          e => e.category.name === data.name
                        );
                        setSelectedCategory(
                          selectedCategory === cat?.category.id ? null : cat?.category.id || null
                        );
                      }}
                    >
                      {categoryData.map((entry, index) => (
                        <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip
                      formatter={(value: number) => formatBRL(value)}
                    />
                  </PieChart>
                </ResponsiveContainer>
                {selectedCategory && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setSelectedCategory(null)}
                    className="w-full mt-4"
                  >
                    Limpar Filtro
                  </Button>
                )}
              </Card>
            </div>

            <Card className="p-6">
              <h3 className="text-lg font-semibold mb-4">
                {selectedCategory ? "Despesas Filtradas" : "Todas as Despesas"}
              </h3>
              {filteredExpenses.length === 0 ? (
                <div className="py-8">
                  <EmptyState
                    icon={TrendingDown}
                    title="Nenhuma despesa filtrada"
                    description="Não há despesas nesta categoria para o período selecionado"
                  />
                </div>
              ) : (
                <div
                  ref={listParentRef}
                  className="h-[600px] overflow-auto"
                  role="list"
                  aria-label="Lista de despesas"
                >
                  <div
                    style={{
                      height: `${rowVirtualizer.getTotalSize()}px`,
                      width: '100%',
                      position: 'relative',
                    }}
                  >
                    {rowVirtualizer.getVirtualItems().map((virtualRow) => {
                      const expense = filteredExpenses[virtualRow.index];
                      return (
                        <div
                          key={expense.id}
                          role="listitem"
                          className="flex items-center justify-between p-4 rounded-lg border hover:bg-muted/50 transition-colors absolute top-0 left-0 w-full"
                          style={{ transform: `translateY(${virtualRow.start}px)` }}
                        >
                          <div className="flex items-center gap-3">
                            <span className="text-2xl">{expense.category.icon}</span>
                            <div>
                              <p className="font-medium">{expense.merchant}</p>
                              <p className="text-sm text-muted-foreground">
                                {formatDateBR(expense.date)} •{" "}
                                {expense.category.name}
                              </p>
                            </div>
                          </div>
                          <span className="text-lg font-semibold text-primary">
                            {formatBRL(expense.amount)}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </Card>
          </>
        )}
      </div>
    </div>
  );
}
