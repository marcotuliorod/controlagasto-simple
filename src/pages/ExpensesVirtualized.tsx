import { useState, useRef } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { useVirtualizer } from "@tanstack/react-virtual";
import { supabase } from "@/integrations/supabase/client";
import { getSessionUser } from "@/lib/sessionUser";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ChevronRight, FileUp, Search, X } from "lucide-react";
import { LargeTitle } from "@/components/ios";
import { formatBRL } from "@/lib/currencyUtils";
import { formatDateBR } from "@/lib/formatters";

/*
 * Lista de gastos. Tocar na linha abre a edição, onde também se exclui: a
 * linha não carrega mais lápis e lixeira (revisão de UX). Sem exportação.
 */

export default function ExpensesVirtualized() {
  const parentRef = useRef<HTMLDivElement>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<string>("all");
  // O Raio-X abre a lista já no ciclo (e na conta) que está mostrando.
  const [params, setParams] = useSearchParams();
  const [dateFrom, setDateFrom] = useState(() => params.get("de") ?? "");
  const [dateTo, setDateTo] = useState(() => params.get("ate") ?? "");
  const accountId = params.get("conta");

  const { data: categories = [] } = useQuery({
    queryKey: ["categories"],
    queryFn: async () => {
      const { data: { user } } = await getSessionUser();
      if (!user) throw new Error("Não autenticado");

      const { data, error } = await supabase
        .from("categories")
        .select("*")
        .or(`user_id.eq.${user.id},is_default.eq.true`)
        .order("name");

      if (error) throw error;
      return data;
    },
  });

  const { data: expenses = [], isLoading } = useQuery({
    queryKey: ["expenses", searchQuery, selectedCategory, dateFrom, dateTo, accountId],
    queryFn: async () => {
      const { data: { user } } = await getSessionUser();
      if (!user) throw new Error("Não autenticado");

      let query = supabase
        .from("expenses")
        .select("*, categories(*)")
        .eq("user_id", user.id)
        .order("date", { ascending: false });

      if (selectedCategory && selectedCategory !== "all") {
        query = query.eq("category_id", selectedCategory);
      }

      if (accountId) {
        query = query.eq("account_id", accountId);
      }

      if (dateFrom) {
        query = query.gte("date", dateFrom);
      }

      if (dateTo) {
        query = query.lte("date", dateTo);
      }

      const { data, error } = await query;
      if (error) throw error;

      if (searchQuery) {
        return data.filter((expense) =>
          expense.merchant?.toLowerCase().includes(searchQuery.toLowerCase()) ||
          expense.notes?.toLowerCase().includes(searchQuery.toLowerCase())
        );
      }

      return data;
    },
  });

  // ⚡ Virtual scrolling configuration
  const rowVirtualizer = useVirtualizer({
    count: expenses.length,
    getScrollElement: () => parentRef.current,
    estimateSize: () => 64,
    overscan: 5, // Render 5 extra items for smooth scrolling
  });

  return (
    <div className="mx-auto min-h-screen max-w-2xl pb-8">
      <LargeTitle
        title="Gastos"
        subtitle={
          isLoading
            ? undefined
            : `${expenses.length} ${expenses.length === 1 ? "gasto" : "gastos"} · ${formatBRL(
                expenses.reduce((sum, e) => sum + Number(e.amount), 0),
              )}`
        }
      />

      <section className="mx-4 mt-2 space-y-2" aria-label="Filtros">
        {accountId && (
          <button
            type="button"
            onClick={() => {
              const next = new URLSearchParams(params);
              next.delete("conta");
              setParams(next, { replace: true });
            }}
            className="flex min-h-9 items-center gap-1 rounded-full bg-accent px-3 text-[15px] text-accent-foreground"
          >
            Só a conta escolhida no Raio-X
            <X className="h-4 w-4" aria-label="Mostrar todas as contas" />
          </button>
        )}
        <div className="relative">
          <Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" aria-hidden="true" />
          <Input
            placeholder="Buscar"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="rounded-[10px] border-0 bg-muted pl-9"
            aria-label="Buscar gastos"
          />
        </div>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          <Select value={selectedCategory} onValueChange={setSelectedCategory}>
            <SelectTrigger aria-label="Filtrar por categoria" className="rounded-[10px] border-0 bg-muted">
              <SelectValue placeholder="Categoria" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todas as categorias</SelectItem>
              {categories.map((cat) => (
                <SelectItem key={cat.id} value={cat.id}>
                  {cat.icon} {cat.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Input
            type="date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            aria-label="Data inicial"
            className="rounded-[10px] border-0 bg-muted"
          />
          <Input
            type="date"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            aria-label="Data final"
            className="rounded-[10px] border-0 bg-muted"
          />
        </div>
      </section>

      {isLoading ? (
        <p className="mx-4 mt-6 text-center text-muted-foreground" role="status" aria-live="polite">
          Carregando gastos...
        </p>
      ) : expenses.length === 0 ? (
        <div className="mx-4 mt-6 flex flex-col items-center gap-3 rounded-[var(--radius-card)] bg-card px-4 py-6 text-center" role="status" aria-live="polite">
          <p>Nenhum gasto encontrado. Importe um extrato para começar.</p>
          <Button asChild>
            <Link to="/import-transactions">
              <FileUp className="mr-2 h-4 w-4" aria-hidden="true" />
              Importar extrato
            </Link>
          </Button>
        </div>
      ) : (
        <div
          ref={parentRef}
          className="mx-4 mt-6 h-[70vh] overflow-auto rounded-[var(--radius-card)] bg-card"
          role="list"
          aria-label="Lista de gastos"
        >
          <div style={{ height: `${rowVirtualizer.getTotalSize()}px`, width: "100%", position: "relative" }}>
            {rowVirtualizer.getVirtualItems().map((virtualRow) => {
              const expense = expenses[virtualRow.index];
              const name = expense.merchant || "Sem descrição";
              const details = [
                expense.categories?.name ?? "Sem categoria",
                formatDateBR(expense.date),
                expense.installment_total ? `parcela ${expense.installment_number}/${expense.installment_total}` : null,
              ].filter(Boolean).join(" · ");
              return (
                <div
                  key={expense.id}
                  // Altura medida de verdade: nome longo quebra a estimativa.
                  ref={rowVirtualizer.measureElement}
                  data-index={virtualRow.index}
                  role="listitem"
                  className="absolute left-0 top-0 w-full border-t-[0.5px] border-border first:border-t-0"
                  style={{ transform: `translateY(${virtualRow.start}px)` }}
                >
                  <Link
                    to={`/expenses/${expense.id}/edit`}
                    aria-label={`Editar gasto ${name}`}
                    className="flex min-h-11 items-center gap-3 px-4 py-[11px] transition-colors active:bg-muted"
                  >
                    <span className="text-2xl" aria-hidden="true">{expense.categories?.icon || "💰"}</span>
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="truncate text-[17px] leading-[22px]">{name}</span>
                      <span className="truncate text-[13px] leading-[18px] text-muted-foreground">{details}</span>
                    </span>
                    <span className="whitespace-nowrap text-[17px] font-semibold tabular-nums">
                      {formatBRL(Number(expense.amount))}
                    </span>
                    <ChevronRight className="h-[18px] w-[18px] shrink-0 text-muted-foreground/60" aria-hidden="true" />
                  </Link>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
