import { useState, useEffect } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronLeft } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { getSessionUser } from "@/lib/sessionUser";
import { useAccounts } from "@/hooks/useAccounts";
import { useBillingCycle } from "@/hooks/useBillingCycle";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { ListRow, ListSection } from "@/components/ios";
import { merchantKey } from "@/lib/importSelection";
import { formatCurrencyBR, parseCurrencyBR } from "@/lib/currencyUtils";
import { formatDateRange } from "@/lib/dateRange";
import { todayISO } from "@/lib/formatters";

/*
 * Editar gasto, no padrão iOS: lista agrupada, rótulo à esquerda e valor à
 * direita (revisão de UX, B1). Excluir mora aqui; a lista de gastos só abre
 * a edição. Formulário em useState, sem Zod (ver CLAUDE.md).
 */

const rowClass = "flex min-h-11 items-center gap-3 px-4 py-1.5 text-[17px] leading-[22px]";
const fieldClass =
  "h-10 flex-1 border-0 bg-transparent px-0 text-right text-[17px] shadow-none focus-visible:ring-0 focus-visible:ring-offset-0";

export default function EditExpense() {
  const { id } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { accounts } = useAccounts();
  const { getDateCycle, getCycleRange } = useBillingCycle();

  const [amount, setAmount] = useState("");
  const [date, setDate] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [accountId, setAccountId] = useState("");
  const [merchant, setMerchant] = useState("");
  const [notes, setNotes] = useState("");
  const [rememberCategory, setRememberCategory] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const { data: expense, isLoading: isLoadingExpense } = useQuery({
    queryKey: ["expense", id],
    queryFn: async () => {
      const { data, error } = await supabase.from("expenses").select("*").eq("id", id).single();
      if (error) throw error;
      return data;
    },
    enabled: !!id,
  });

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

  useEffect(() => {
    if (expense) {
      setAmount(formatCurrencyBR(Number(expense.amount)));
      setDate(expense.date);
      setCategoryId(expense.category_id || "");
      setAccountId(expense.account_id || "");
      setMerchant(expense.merchant || "");
      setNotes(expense.notes || "");
    }
  }, [expense]);

  const categoryChanged = !!categoryId && categoryId !== (expense?.category_id || "");

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ["expenses"] });
    queryClient.invalidateQueries({ queryKey: ["expense", id] });
    queryClient.invalidateQueries({ queryKey: ["cycle_summary"] });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const amountNum = parseCurrencyBR(amount);
    if (!Number.isFinite(amountNum) || amountNum <= 0) {
      toast.error("O valor precisa ser maior que zero");
      return;
    }
    if (date > todayISO()) {
      toast.error("A data não pode ser futura");
      return;
    }

    setIsSubmitting(true);
    try {
      const { error } = await supabase
        .from("expenses")
        .update({
          amount: amountNum,
          date,
          category_id: categoryId || null,
          account_id: accountId || null,
          merchant: merchant || null,
          notes: notes || null,
        })
        .eq("id", id);
      if (error) throw error;

      // Categoria trocada vira regra do estabelecimento: a próxima importação
      // já sugere a mesma. Falhar aqui não desfaz a edição.
      const key = merchantKey(merchant || "");
      if (categoryChanged && rememberCategory && key) {
        const { error: ruleError } = await supabase
          .from("merchant_rules")
          .upsert(
            { user_id: expense.user_id, merchant_key: key, category_id: categoryId },
            { onConflict: "user_id,merchant_key" },
          );
        if (ruleError) console.warn("Regra de categoria não salva:", ruleError);
      }

      toast.success("Gasto atualizado");
      invalidate();
      navigate("/expenses");
    } catch (error: unknown) {
      toast.error("Não foi possível salvar o gasto. Tente de novo.");
      console.error(error);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = async () => {
    const { error } = await supabase.from("expenses").delete().eq("id", id);
    if (error) {
      toast.error("Não foi possível excluir o gasto. Tente de novo.");
      console.error(error);
      return;
    }
    toast.success("Gasto excluído");
    invalidate();
    navigate("/expenses");
  };

  const cycleLabel = (() => {
    if (!date) return null;
    const [year, month] = getDateCycle(date).split("-").map(Number);
    const { start, end } = getCycleRange(year, month);
    return formatDateRange(start, end);
  })();

  if (isLoadingExpense) {
    return (
      <div className="mx-auto max-w-2xl p-4" role="status" aria-live="polite">
        <p className="text-center text-muted-foreground">Carregando o gasto...</p>
      </div>
    );
  }

  return (
    <div className="mx-auto min-h-screen max-w-2xl pb-8">
      <div className="grid grid-cols-[1fr_auto_1fr] items-center px-2 pt-3">
        <Link
          to="/expenses"
          className="flex min-h-11 items-center text-[17px] text-primary"
          aria-label="Voltar para os gastos"
        >
          <ChevronLeft className="h-6 w-6" aria-hidden="true" />
          Gastos
        </Link>
        <h1 className="text-[17px] font-semibold">Editar gasto</h1>
        <span />
      </div>

      <form onSubmit={handleSubmit}>
        <ListSection footer={cycleLabel ? `Entra no ciclo de ${cycleLabel}.` : undefined}>
          <label className={rowClass} htmlFor="amount">
            <span className="shrink-0">Valor (R$)</span>
            <Input
              id="amount"
              inputMode="decimal"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              required
              className={`${fieldClass} font-semibold tabular-nums`}
            />
          </label>
          <label className={rowClass} htmlFor="date">
            <span className="shrink-0">Data</span>
            <Input
              id="date"
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              required
              max={todayISO()}
              className={`${fieldClass} justify-end`}
            />
          </label>
          <label className={rowClass} htmlFor="merchant">
            <span className="shrink-0">Estabelecimento</span>
            <Input
              id="merchant"
              value={merchant}
              onChange={(e) => setMerchant(e.target.value)}
              placeholder="Nome"
              className={fieldClass}
            />
          </label>
        </ListSection>

        <ListSection
          footer={
            categoryChanged
              ? "Com a opção ligada, os próximos gastos deste estabelecimento já entram nesta categoria."
              : undefined
          }
        >
          <div className={rowClass}>
            <span className="shrink-0" id="category-label">Categoria</span>
            {/* key: o Select do Radix só mostra o rótulo se o item existir quando o
                value chega; categorias e contas carregam depois do gasto. */}
            <Select
              key={`cat-${categories.length}-${categoryId}`}
              value={categoryId}
              onValueChange={setCategoryId}
            >
              <SelectTrigger
                id="category"
                aria-labelledby="category-label"
                className="h-10 flex-1 justify-end gap-2 border-0 bg-transparent px-0 text-[17px] text-muted-foreground shadow-none focus:ring-0"
              >
                <SelectValue placeholder="Escolher" />
              </SelectTrigger>
              <SelectContent>
                {categories.map((category) => (
                  <SelectItem key={category.id} value={category.id}>
                    {category.icon} {category.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          {categoryChanged && (
            <label className={rowClass} htmlFor="remember-category">
              <span className="flex-1">Usar esta categoria nas próximas</span>
              <Switch id="remember-category" checked={rememberCategory} onCheckedChange={setRememberCategory} />
            </label>
          )}
          <div className={rowClass}>
            <span className="shrink-0" id="account-label">Conta</span>
            <Select
              key={`acc-${accounts?.length ?? 0}-${accountId}`}
              value={accountId}
              onValueChange={setAccountId}
            >
              <SelectTrigger
                id="account"
                aria-labelledby="account-label"
                className="h-10 flex-1 justify-end gap-2 border-0 bg-transparent px-0 text-[17px] text-muted-foreground shadow-none focus:ring-0"
              >
                <SelectValue placeholder="Escolher" />
              </SelectTrigger>
              <SelectContent>
                {accounts?.filter((a) => a.is_active).map((acc) => (
                  <SelectItem key={acc.id} value={acc.id}>
                    {acc.icon} {acc.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </ListSection>

        {expense?.installment_total && (
          <ListSection>
            <ListRow title="Parcela" value={`${expense.installment_number} de ${expense.installment_total}`} />
          </ListSection>
        )}

        <ListSection header="Observações">
          <Textarea
            id="notes"
            aria-label="Observações"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Uma nota sobre este gasto"
            rows={3}
            className="rounded-none border-0 bg-transparent text-[17px] shadow-none focus-visible:ring-0 focus-visible:ring-offset-0"
          />
        </ListSection>

        <div className="mx-4 mt-6">
          <Button type="submit" className="w-full" disabled={isSubmitting}>
            {isSubmitting ? "Salvando..." : "Salvar"}
          </Button>
        </div>
      </form>

      <ListSection>
        <ListRow title="Excluir gasto" tone="destructive" onClick={() => setConfirmDelete(true)} />
      </ListSection>

      <AlertDialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir este gasto?</AlertDialogTitle>
            <AlertDialogDescription>Ele sai dos totais do ciclo.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={handleDelete}>Excluir</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
