-- PR 2 da redução de escopo: dados do núcleo (aditiva, nada é apagado).
--
-- * money_movements: entradas que não são gasto (renda e aportes), lidas do
--   mesmo extrato. Sem elas o app não sabe quanto entrou nem quanto sobrou.
-- * merchant_rules: categoria que a pessoa escolheu para um estabelecimento;
--   a próxima importação usa esta escolha antes de qualquer palpite.
-- * expenses.installment_number/installment_total: compra parcelada da fatura.
-- * import_sessions.account_id e diagnosis: a conta da importação e o
--   diagnóstico da educadora (preenchido no PR 4).
-- * get_cycle_summary: o resumo do ciclo que o Raio-X (PR 3) lê numa ida só.
-- * Categorias padrão "Juros e tarifas", "Apostas" e "Dinheiro sacado"
--   (parecer financeiro: nunca diluir juros em "Serviços").

-- ---------------------------------------------------------------------------
-- money_movements
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.money_movements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  account_id uuid REFERENCES public.accounts(id) ON DELETE SET NULL,
  import_session_id uuid REFERENCES public.import_sessions(id) ON DELETE SET NULL,
  date date NOT NULL,
  amount numeric(12,2) NOT NULL CHECK (amount > 0),
  -- Parecer financeiro (05/12): renda, aporte, resgate, rendimento e estorno.
  -- Resgate é dinheiro da própria pessoa voltando (nem renda nem gasto);
  -- rendimento é renda de capital; estorno sem compra de origem abate o gasto.
  kind text NOT NULL CHECK (kind IN ('income', 'investment', 'redemption', 'yield', 'refund')),
  description text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_money_movements_user_date
  ON public.money_movements (user_id, date);
CREATE INDEX IF NOT EXISTS idx_money_movements_import_session
  ON public.money_movements (import_session_id);

ALTER TABLE public.money_movements ENABLE ROW LEVEL SECURITY;

CREATE POLICY "money_movements_select_own" ON public.money_movements
  FOR SELECT TO authenticated USING ((SELECT auth.uid()) = user_id);
CREATE POLICY "money_movements_insert_own" ON public.money_movements
  FOR INSERT TO authenticated WITH CHECK ((SELECT auth.uid()) = user_id);
CREATE POLICY "money_movements_update_own" ON public.money_movements
  FOR UPDATE TO authenticated
  USING ((SELECT auth.uid()) = user_id) WITH CHECK ((SELECT auth.uid()) = user_id);
CREATE POLICY "money_movements_delete_own" ON public.money_movements
  FOR DELETE TO authenticated USING ((SELECT auth.uid()) = user_id);

-- ---------------------------------------------------------------------------
-- merchant_rules
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.merchant_rules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  -- Nome do estabelecimento normalizado (minúsculas, espaços simples).
  merchant_key text NOT NULL CHECK (length(merchant_key) BETWEEN 1 AND 200),
  category_id uuid NOT NULL REFERENCES public.categories(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, merchant_key)
);

ALTER TABLE public.merchant_rules ENABLE ROW LEVEL SECURITY;

CREATE POLICY "merchant_rules_select_own" ON public.merchant_rules
  FOR SELECT TO authenticated USING ((SELECT auth.uid()) = user_id);
CREATE POLICY "merchant_rules_insert_own" ON public.merchant_rules
  FOR INSERT TO authenticated WITH CHECK ((SELECT auth.uid()) = user_id);
CREATE POLICY "merchant_rules_update_own" ON public.merchant_rules
  FOR UPDATE TO authenticated
  USING ((SELECT auth.uid()) = user_id) WITH CHECK ((SELECT auth.uid()) = user_id);
CREATE POLICY "merchant_rules_delete_own" ON public.merchant_rules
  FOR DELETE TO authenticated USING ((SELECT auth.uid()) = user_id);

CREATE TRIGGER update_merchant_rules_updated_at
  BEFORE UPDATE ON public.merchant_rules
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- ---------------------------------------------------------------------------
-- Colunas novas
-- ---------------------------------------------------------------------------
ALTER TABLE public.expenses
  ADD COLUMN IF NOT EXISTS installment_number smallint,
  ADD COLUMN IF NOT EXISTS installment_total smallint;

ALTER TABLE public.expenses
  DROP CONSTRAINT IF EXISTS expenses_installment_check;
ALTER TABLE public.expenses
  ADD CONSTRAINT expenses_installment_check CHECK (
    (installment_number IS NULL AND installment_total IS NULL)
    OR (installment_total BETWEEN 2 AND 99
        AND installment_number BETWEEN 1 AND installment_total)
  );

ALTER TABLE public.import_sessions
  ADD COLUMN IF NOT EXISTS account_id uuid REFERENCES public.accounts(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS diagnosis jsonb;

-- ---------------------------------------------------------------------------
-- Categorias padrão do parecer financeiro
-- ---------------------------------------------------------------------------
INSERT INTO public.categories (name, icon, color, is_default, user_id)
SELECT v.name, v.icon, v.color, true, NULL
FROM (VALUES
  ('Juros e tarifas', '🏦', '#dc2626'),
  ('Apostas', '🎰', '#7c3aed'),
  ('Dinheiro sacado', '💵', '#64748b')
) AS v(name, icon, color)
WHERE NOT EXISTS (
  SELECT 1 FROM public.categories c WHERE c.is_default AND c.name = v.name
);

-- ---------------------------------------------------------------------------
-- get_cycle_summary
-- ---------------------------------------------------------------------------
-- SECURITY INVOKER: lê só o que a RLS deixa o chamador ver. O ciclo vem de
-- get_billing_period, que confere o próprio usuário.
CREATE OR REPLACE FUNCTION public.get_cycle_summary(p_reference_date date DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_user uuid := auth.uid();
  v_ref date := COALESCE(p_reference_date, (now() AT TIME ZONE 'America/Sao_Paulo')::date);
  v_start date;
  v_end date;
  v_prev_start date;
  v_spent numeric;
  v_prev_spent numeric;
  v_income numeric;
  v_invested numeric;
  v_count integer;
  v_categories jsonb;
  v_installments numeric;
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'não autenticado' USING ERRCODE = '42501';
  END IF;

  SELECT start_date, end_date INTO v_start, v_end
  FROM public.get_billing_period(v_user, v_ref);

  SELECT start_date INTO v_prev_start
  FROM public.get_billing_period(v_user, v_start - 1);

  SELECT COALESCE(SUM(amount), 0), COUNT(*)
  INTO v_spent, v_count
  FROM public.expenses
  WHERE user_id = v_user AND date >= v_start AND date < v_end;

  -- Estorno sem compra de origem abate o gasto do ciclo.
  v_spent := v_spent - COALESCE((
    SELECT SUM(amount) FROM public.money_movements
    WHERE user_id = v_user AND kind = 'refund' AND date >= v_start AND date < v_end
  ), 0);

  SELECT COALESCE(SUM(amount), 0) INTO v_prev_spent
  FROM public.expenses
  WHERE user_id = v_user AND date >= v_prev_start AND date < v_start;

  -- Rendimento conta como renda; resgate não entra em nada (é a pessoa
  -- tirando o próprio dinheiro). As regras finas do parecer (estorno, renda
  -- média, comprometimento) chegam com o Raio-X no PR 3.
  SELECT
    COALESCE(SUM(amount) FILTER (WHERE kind IN ('income', 'yield')), 0),
    COALESCE(SUM(amount) FILTER (WHERE kind = 'investment'), 0)
  INTO v_income, v_invested
  FROM public.money_movements
  WHERE user_id = v_user AND date >= v_start AND date < v_end;

  -- Parcelas que ainda vão cair: (total - número) × valor da parcela, pela
  -- última parcela vista de cada compra no ciclo.
  SELECT COALESCE(SUM((installment_total - installment_number) * amount), 0)
  INTO v_installments
  FROM public.expenses
  WHERE user_id = v_user AND date >= v_start AND date < v_end
    AND installment_total IS NOT NULL;

  SELECT COALESCE(jsonb_agg(c ORDER BY (c->>'total')::numeric DESC), '[]'::jsonb)
  INTO v_categories
  FROM (
    SELECT jsonb_build_object(
      'category_id', e.category_id,
      'name', COALESCE(cat.name, 'Sem categoria'),
      'color', cat.color,
      'icon', cat.icon,
      'total', SUM(e.amount),
      'count', COUNT(*)
    ) AS c
    FROM public.expenses e
    LEFT JOIN public.categories cat ON cat.id = e.category_id
    WHERE e.user_id = v_user AND e.date >= v_start AND e.date < v_end
    GROUP BY e.category_id, cat.name, cat.color, cat.icon
  ) s;

  RETURN jsonb_build_object(
    'start_date', v_start,
    'end_date', v_end,
    'total_spent', v_spent,
    'expense_count', v_count,
    'previous_total_spent', v_prev_spent,
    'income', v_income,
    'invested', v_invested,
    'left_over', v_income - v_spent - v_invested,
    'installments_ahead', v_installments,
    'by_category', v_categories
  );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.get_cycle_summary(date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_cycle_summary(date) TO authenticated;
