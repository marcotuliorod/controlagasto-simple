import { Link, useSearchParams } from "react-router-dom";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { ChevronDown, ChevronLeft, ChevronRight, FileUp, Settings as SettingsIcon } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useAccounts } from "@/hooks/useAccounts";
import { CategoryDot, LargeTitle, ListRow, ListSection, StatTile } from "@/components/ios";
import { InsightsCard } from "@/components/InsightsCard";
import { formatBRL } from "@/lib/currencyUtils";
import { formatDateRange } from "@/lib/dateRange";
import {
  type CycleSummary,
  cardBillNotice,
  categoryShares,
  commitmentPercent,
  isEmptyCycle,
  lastDayOfCycle,
  neighborCycles,
  cycleLabel,
  normalizeCycleSummary,
  showLeftOver,
  spendingChange,
} from "@/lib/cycleSummary";

/*
 * Raio-X do ciclo (PR 3 da redução de escopo). Uma ida ao banco
 * (`get_cycle_summary`); as regras do que aparece moram em
 * `src/lib/cycleSummary.ts`. Barras em CSS: o recharts saiu do app.
 */

/**
 * Sem `ciclo` na URL, o banco escolhe o ciclo da transação mais recente da
 * última importação (issue #124): quem importa em dezembro o extrato de
 * novembro abre em novembro. Ciclo e conta ficam na URL para o voltar do
 * navegador e o link "Ver os gastos do ciclo" funcionarem.
 */
function useCycleSummary(referenceDate: string | null, accountId: string | null) {
  return useQuery({
    queryKey: ["cycle_summary", referenceDate, accountId],
    queryFn: async (): Promise<CycleSummary> => {
      // Os dois nomes vão sempre, mesmo nulos: é o que separa esta versão da
      // antiga, de um parâmetro, que sai no PR 6.
      const { data, error } = await supabase.rpc("get_cycle_summary", {
        p_reference_date: referenceDate,
        p_account_id: accountId,
      });
      if (error) throw error;
      return normalizeCycleSummary((data ?? {}) as Record<string, unknown>);
    },
    // Trocar de ciclo mantém os números na tela até os novos chegarem.
    placeholderData: keepPreviousData,
  });
}

/** Hoje em São Paulo, `YYYY-MM-DD`: o mesmo relógio do banco. */
function todaySaoPaulo(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
}

const settingsLink = (
  <Link
    to="/settings"
    aria-label="Ajustes"
    className="mb-1 flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-primary transition-colors active:bg-muted"
  >
    <SettingsIcon className="h-6 w-6" aria-hidden="true" />
  </Link>
);

function RaioXSkeleton() {
  return (
    <div className="mx-4 mt-6 space-y-3" aria-busy="true" aria-label="Carregando o Raio-X">
      <div className="raio-x-stats">
        <Skeleton className="h-16 rounded-[18px]" />
        <Skeleton className="h-16 rounded-[18px]" />
      </div>
      <Skeleton className="h-40 rounded-[var(--radius-card)]" />
    </div>
  );
}

function ChangeLine({ change }: { change: number | null }) {
  if (change === null) return null;
  if (change === 0) return <>O mesmo valor do ciclo anterior.</>;
  return (
    <>
      {formatBRL(Math.abs(change))} {change > 0 ? "a mais" : "a menos"} que o ciclo anterior.
    </>
  );
}

export default function Dashboard() {
  const [params, setParams] = useSearchParams();
  const referenceDate = params.get("ciclo");
  const accountId = params.get("conta");
  const { data: summary, isLoading, isError, refetch } = useCycleSummary(referenceDate, accountId);
  const { accounts } = useAccounts();
  const activeAccounts = (accounts ?? []).filter((a) => a.is_active || a.id === accountId);

  const subtitle = summary ? formatDateRange(summary.start_date, summary.end_date) : "Ciclo";
  const today = todaySaoPaulo();
  const neighbors = summary ? neighborCycles(summary, today) : null;

  const update = (key: "ciclo" | "conta", value: string | null) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    // O ciclo aberto vira explícito: trocar a conta não pode pular de ciclo.
    if (key === "conta" && summary && !next.has("ciclo")) next.set("ciclo", summary.start_date);
    setParams(next, { replace: true });
  };

  return (
    <div className="mx-auto min-h-screen max-w-2xl pb-8">
      <LargeTitle title="Raio-X" subtitle={subtitle} action={settingsLink} />

      {summary && (
        <section className="mx-4 mt-1 flex flex-col gap-2" aria-label="Ciclo e conta">
          <div className="flex items-center gap-2">
            <div className="flex min-w-0 flex-1 items-center justify-between rounded-[10px] bg-muted p-0.5">
              <Button
                variant="ghost"
                size="icon"
                className="h-11 w-11 shrink-0"
                aria-label="Ciclo anterior"
                onClick={() => neighbors && update("ciclo", neighbors.previous)}
              >
                <ChevronLeft className="h-5 w-5" aria-hidden="true" />
              </Button>
              <span className="min-w-0 flex-1 truncate px-1 text-center text-sm font-medium" aria-live="polite">
                {cycleLabel(summary, today)}
              </span>
              <Button
                variant="ghost"
                size="icon"
                className="h-11 w-11 shrink-0"
                aria-label="Próximo ciclo"
                disabled={!neighbors?.next}
                onClick={() => neighbors?.next && update("ciclo", neighbors.next)}
              >
                <ChevronRight className="h-5 w-5" aria-hidden="true" />
              </Button>
            </div>
            {neighbors?.next && (
              <Button variant="ghost" className="h-11 shrink-0 px-2 text-primary" onClick={() => update("ciclo", today)}>
                Ciclo atual
              </Button>
            )}
          </div>
          {activeAccounts.length > 1 && (
            // <select> nativo: no iPhone abre a roda do sistema, e o Select do
            // Radix custava 5 KB gz nesta rota (orçamento de 220 KB, ADR 0006).
            <div className="relative">
              <select
                aria-label="Conta"
                value={accountId ?? "all"}
                onChange={(e) => update("conta", e.target.value === "all" ? null : e.target.value)}
                className="h-11 w-full appearance-none truncate rounded-[10px] border-0 bg-muted pl-3 pr-9 text-left text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
              >
                <option value="all">Todas as contas</option>
                {activeAccounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.icon} {a.name}
                  </option>
                ))}
              </select>
              <ChevronDown
                className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 opacity-50"
                aria-hidden="true"
              />
            </div>
          )}
        </section>
      )}

      {isLoading && <RaioXSkeleton />}

      {isError && (
        <ListSection footer="Confira a conexão e tente de novo.">
          <ListRow title="Não foi possível carregar o Raio-X" />
          <ListRow title="Tentar de novo" tone="primary" onClick={() => refetch()} />
        </ListSection>
      )}

      {summary && isEmptyCycle(summary) && <EmptyCycle />}

      {summary && !isEmptyCycle(summary) && <CycleView summary={summary} />}
    </div>
  );
}

function EmptyCycle() {
  return (
    <ListSection footer="CSV, OFX ou PDF do seu banco. O app separa gastos, entradas e o que fica de fora.">
      <div className="flex flex-col items-start gap-3 px-4 py-4">
        <p className="text-[17px] leading-[22px]">
          Nada importado neste ciclo. Envie o extrato ou a fatura do cartão para ver para onde vai seu dinheiro.
        </p>
        <Button asChild>
          <Link to="/import-transactions">
            <FileUp className="mr-2 h-4 w-4" aria-hidden="true" />
            Importar extrato
          </Link>
        </Button>
      </div>
    </ListSection>
  );
}

/** Lista de gastos já filtrada no ciclo (e na conta) do Raio-X. */
function expensesLink(summary: CycleSummary & { account_id?: string | null }): string {
  const q = new URLSearchParams({ de: summary.start_date, ate: lastDayOfCycle(summary) });
  if (summary.account_id) q.set("conta", summary.account_id);
  return `/expenses?${q.toString()}`;
}

function CycleView({ summary }: { summary: CycleSummary }) {
  const change = spendingChange(summary);
  const commitment = commitmentPercent(summary);
  const notice = cardBillNotice(summary);
  const shares = categoryShares(summary);

  return (
    <>
      <section className="mx-4 mt-6" aria-label="Números do ciclo">
        <div className="raio-x-stats">
          <StatTile label="Gasto no ciclo" value={formatBRL(summary.total_spent)} />
          {summary.income > 0 && <StatTile label="Entradas" value={formatBRL(summary.income)} />}
          {showLeftOver(summary) && (
            <StatTile
              label={summary.left_over >= 0 ? "Sobrou" : "Faltou"}
              value={formatBRL(Math.abs(summary.left_over))}
              tone={summary.left_over >= 0 ? "positive" : "warning"}
            />
          )}
          {summary.invested > 0 && <StatTile label="Guardado" value={formatBRL(summary.invested)} />}
          {summary.installments_ahead > 0 && (
            <StatTile label="Parcelas a vencer" value={formatBRL(summary.installments_ahead)} />
          )}
        </div>
        <p className="mx-5 mt-2 text-[13px] leading-[18px] text-muted-foreground">
          {summary.expense_count} {summary.expense_count === 1 ? "gasto" : "gastos"} no ciclo.{" "}
          <ChangeLine change={change} />
          {!showLeftOver(summary) && " Importe o extrato da conta para ver quanto entrou e quanto sobrou."}
        </p>
      </section>

      {notice && (
        <ListSection
          footer={
            notice === "missing"
              ? "Sem a fatura, o gasto do ciclo aparece menor do que é."
              : "Se você usa cartão de crédito, os gastos dele só entram pela fatura."
          }
        >
          <ListRow
            title={notice === "missing" ? "A fatura do cartão deste ciclo não foi importada" : "Importe a fatura do cartão"}
            to="/import-transactions"
            tone="primary"
          />
        </ListSection>
      )}

      {commitment !== null && (
        <ListSection
          header="Parcelas"
          footer="Parcelas que já vão cair nos próximos 3 ciclos, comparadas com a sua renda média."
        >
          <ListRow
            title="Renda comprometida com parcelas"
            value={`${commitment}%`}
          />
          <ListRow title="Nos próximos 3 ciclos" value={formatBRL(summary.installments_next_3_cycles)} />
        </ListSection>
      )}

      {shares.length > 0 && (
        <ListSection header="Para onde foi">
          {shares.map((c) => (
            <div key={c.category_id ?? "sem-categoria"} className="flex flex-col gap-1.5 px-4 py-[11px]">
              <div className="flex items-center gap-3 text-[17px] leading-[22px]">
                <CategoryDot color={c.color ?? "#8e8e93"} />
                <span className="min-w-0 flex-1 truncate">{c.name}</span>
                <span className="whitespace-nowrap tabular-nums text-muted-foreground">{formatBRL(c.total)}</span>
              </div>
              <div
                className="h-1.5 overflow-hidden rounded-full bg-muted"
                role="img"
                aria-label={`${c.name}: ${c.share}% do gasto`}
              >
                <div
                  className="h-full rounded-full"
                  style={{ width: `${Math.max(c.share, 2)}%`, backgroundColor: c.color ?? "#8e8e93" }}
                />
              </div>
            </div>
          ))}
        </ListSection>
      )}

      <ListSection header="Gastos">
        <ListRow title="Ver os gastos do ciclo" to={expensesLink(summary)} />
        <ListRow title="Importar outro arquivo" to="/import-transactions" />
      </ListSection>

      <div className="mx-4 mt-6">
        <InsightsCard />
      </div>
    </>
  );
}
