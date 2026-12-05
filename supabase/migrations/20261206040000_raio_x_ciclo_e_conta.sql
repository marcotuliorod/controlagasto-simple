-- PR 3b da redução de escopo (issue #124): o Raio-X ganha seletor de ciclo e
-- de conta.
--
-- * p_account_id: com conta, gasto, entradas, aportes, parcelas e categorias
--   contam só aquela conta. A RLS continua limitando o que se lê, então
--   passar a conta de outra pessoa devolve tudo zerado.
-- * Sem p_reference_date, o ciclo é o da transação mais recente da última
--   importação (até hoje), e não o de hoje: quem importa em 05/12 o extrato
--   de novembro precisa ver novembro na primeira sessão.
--
-- A assinatura muda e a migration não apaga nada: a versão de um parâmetro,
-- get_cycle_summary(date), fica para o shell de PWA antigo e sai na limpeza
-- do banco (PR 6). Para as duas não ficarem ambíguas, os dois parâmetros
-- daqui não têm DEFAULT: o app sempre manda os dois (null quando não há),
-- e o PostgREST escolhe a função pelos nomes enviados.

CREATE OR REPLACE FUNCTION public.get_cycle_summary(
  p_reference_date date,
  p_account_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_user uuid := auth.uid();
  v_today date := (now() AT TIME ZONE 'America/Sao_Paulo')::date;
  v_ref date;
  v_last_session uuid;
  v_start date;
  v_end date;
  v_prev_start date;
  v_prev2_start date;
  v_spent numeric;
  v_prev_spent numeric;
  v_income numeric;
  v_invested numeric;
  v_count integer;
  v_categories jsonb;
  v_installments numeric;
  v_installments_3 numeric;
  v_income_3 numeric;
  v_income_cycles integer;
  v_has_card_account boolean;
  v_has_card_expenses boolean;
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'não autenticado' USING ERRCODE = '42501';
  END IF;

  v_ref := p_reference_date;
  IF v_ref IS NULL THEN
    SELECT id INTO v_last_session
    FROM public.import_sessions
    WHERE user_id = v_user
    ORDER BY created_at DESC
    LIMIT 1;

    IF v_last_session IS NOT NULL THEN
      SELECT MAX(d) INTO v_ref
      FROM (
        SELECT date AS d FROM public.expenses
        WHERE user_id = v_user AND import_session_id = v_last_session AND date <= v_today
        UNION ALL
        SELECT date FROM public.money_movements
        WHERE user_id = v_user AND import_session_id = v_last_session AND date <= v_today
      ) last_import;
    END IF;

    v_ref := COALESCE(v_ref, v_today);
  END IF;

  SELECT start_date, end_date INTO v_start, v_end
  FROM public.get_billing_period(v_user, v_ref);

  SELECT start_date INTO v_prev_start
  FROM public.get_billing_period(v_user, v_start - 1);

  SELECT start_date INTO v_prev2_start
  FROM public.get_billing_period(v_user, v_prev_start - 1);

  SELECT COALESCE(SUM(amount), 0), COUNT(*)
  INTO v_spent, v_count
  FROM public.expenses
  WHERE user_id = v_user AND date >= v_start AND date < v_end
    AND (p_account_id IS NULL OR account_id = p_account_id);

  -- Estorno sem compra de origem abate o gasto do ciclo.
  v_spent := v_spent - COALESCE((
    SELECT SUM(amount) FROM public.money_movements
    WHERE user_id = v_user AND kind = 'refund' AND date >= v_start AND date < v_end
      AND (p_account_id IS NULL OR account_id = p_account_id)
  ), 0);

  SELECT COALESCE(SUM(amount), 0) INTO v_prev_spent
  FROM public.expenses
  WHERE user_id = v_user AND date >= v_prev_start AND date < v_start
    AND (p_account_id IS NULL OR account_id = p_account_id);

  v_prev_spent := v_prev_spent - COALESCE((
    SELECT SUM(amount) FROM public.money_movements
    WHERE user_id = v_user AND kind = 'refund' AND date >= v_prev_start AND date < v_start
      AND (p_account_id IS NULL OR account_id = p_account_id)
  ), 0);

  -- Rendimento conta como renda; resgate não entra em nada (é a pessoa
  -- tirando o próprio dinheiro).
  SELECT
    COALESCE(SUM(amount) FILTER (WHERE kind IN ('income', 'yield')), 0),
    COALESCE(SUM(amount) FILTER (WHERE kind = 'investment'), 0)
  INTO v_income, v_invested
  FROM public.money_movements
  WHERE user_id = v_user AND date >= v_start AND date < v_end
    AND (p_account_id IS NULL OR account_id = p_account_id);

  -- Renda dos 3 ciclos (este e os 2 anteriores), contando só os ciclos que
  -- têm renda importada.
  SELECT COALESCE(SUM(total), 0), COUNT(*)
  INTO v_income_3, v_income_cycles
  FROM (
    SELECT
      CASE
        WHEN date >= v_start THEN 0
        WHEN date >= v_prev_start THEN 1
        ELSE 2
      END AS cycle,
      SUM(amount) AS total
    FROM public.money_movements
    WHERE user_id = v_user AND kind IN ('income', 'yield')
      AND date >= v_prev2_start AND date < v_end
      AND (p_account_id IS NULL OR account_id = p_account_id)
    GROUP BY 1
  ) per_cycle;

  -- Parcelas que ainda vão cair, pela parcela vista no ciclo:
  -- todas as restantes, e as que caem nos próximos 3 ciclos.
  SELECT
    COALESCE(SUM((installment_total - installment_number) * amount), 0),
    COALESCE(SUM(LEAST(installment_total - installment_number, 3) * amount), 0)
  INTO v_installments, v_installments_3
  FROM public.expenses
  WHERE user_id = v_user AND date >= v_start AND date < v_end
    AND installment_total IS NOT NULL
    AND (p_account_id IS NULL OR account_id = p_account_id);

  SELECT EXISTS (
    SELECT 1 FROM public.accounts
    WHERE user_id = v_user AND type = 'credit_card'
      AND (p_account_id IS NULL OR id = p_account_id)
  ) INTO v_has_card_account;

  SELECT EXISTS (
    SELECT 1
    FROM public.expenses e
    JOIN public.accounts a ON a.id = e.account_id
    WHERE e.user_id = v_user AND a.type = 'credit_card'
      AND e.date >= v_start AND e.date < v_end
      AND (p_account_id IS NULL OR e.account_id = p_account_id)
  ) INTO v_has_card_expenses;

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
      AND (p_account_id IS NULL OR e.account_id = p_account_id)
    GROUP BY e.category_id, cat.name, cat.color, cat.icon
  ) s;

  RETURN jsonb_build_object(
    'start_date', v_start,
    'reference_date', v_ref,
    'account_id', p_account_id,
    'end_date', v_end,
    'total_spent', v_spent,
    'expense_count', v_count,
    'previous_total_spent', v_prev_spent,
    'income', v_income,
    'invested', v_invested,
    'left_over', v_income - v_spent - v_invested,
    'installments_ahead', v_installments,
    'installments_next_3_cycles', v_installments_3,
    'average_income_3_cycles',
      CASE WHEN v_income_cycles > 0 THEN round(v_income_3 / v_income_cycles, 2) ELSE 0 END,
    'income_cycles', v_income_cycles,
    'has_card_account', v_has_card_account,
    'has_card_expenses', v_has_card_expenses,
    'by_category', v_categories
  );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.get_cycle_summary(date, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_cycle_summary(date, uuid) TO authenticated;
