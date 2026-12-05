import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { FileUp, Settings as SettingsIcon } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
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
  normalizeCycleSummary,
  showLeftOver,
  spendingChange,
} from "@/lib/cycleSummary";

/*
 * Raio-X do ciclo (PR 3 da redução de escopo). Uma ida ao banco
 * (`get_cycle_summary`); as regras do que aparece moram em
 * `src/lib/cycleSummary.ts`. Barras em CSS: o recharts saiu do app.
 */

const CYCLE_SUMMARY_KEY = ["cycle_summary"] as const;

function useCycleSummary() {
  return useQuery({
    queryKey: CYCLE_SUMMARY_KEY,
    queryFn: async (): Promise<CycleSummary> => {
      const { data, error } = await supabase.rpc("get_cycle_summary");
      if (error) throw error;
      return normalizeCycleSummary((data ?? {}) as Record<string, unknown>);
    },
  });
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
  const { data: summary, isLoading, isError, refetch } = useCycleSummary();

  const subtitle = summary ? formatDateRange(summary.start_date, summary.end_date) : "Ciclo atual";

  return (
    <div className="mx-auto min-h-screen max-w-2xl pb-8">
      <LargeTitle title="Raio-X" subtitle={subtitle} action={settingsLink} />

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
        <ListRow title="Ver os gastos do ciclo" to="/expenses" />
        <ListRow title="Importar outro arquivo" to="/import-transactions" />
      </ListSection>

      <div className="mx-4 mt-6">
        <InsightsCard />
      </div>
    </>
  );
}
