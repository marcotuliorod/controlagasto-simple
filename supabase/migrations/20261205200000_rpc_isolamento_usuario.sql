-- Isolamento por usuário nas funções SECURITY DEFINER expostas por RPC.
--
-- O Security Advisor (lints 0028/0029) listava 15 funções SECURITY DEFINER
-- executáveis pelo papel `anon`. Três delas recebem `p_user_id` e não
-- conferiam quem chamava: com a chave pública do app (que vai no bundle) e o
-- UUID de um usuário, qualquer pessoa lia, sem login, o total gasto no mês
-- (`sum_expenses_in_month`), os componentes do score
-- (`calculate_financial_health_score`) e o dia de ciclo (`get_billing_period`)
-- de outra conta. O RLS não protege aqui: SECURITY DEFINER roda como o dono.
--
-- Esta migration:
--   1. cria `assert_self_or_service`, a guarda única;
--   2. aplica a guarda nas três funções (corpo idêntico ao anterior);
--   3. tira EXECUTE de PUBLIC/anon em todas, e de `authenticated` nas que o
--      app não chama pelo cliente (funções de trigger e de cron).

-- 1. Guarda -----------------------------------------------------------------
-- Passa quando: a chamada não veio pela API (cron, migration, SQL direto: não
-- há claims de JWT), quando o JWT é de service_role (edge functions de cron),
-- ou quando o usuário logado é o próprio dono do dado.
CREATE OR REPLACE FUNCTION public.assert_self_or_service(p_user_id uuid)
RETURNS void
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_claims text := nullif(current_setting('request.jwt.claims', true), '');
BEGIN
  IF v_claims IS NULL THEN
    RETURN;
  END IF;
  IF coalesce(auth.role(), '') = 'service_role' THEN
    RETURN;
  END IF;
  IF auth.uid() IS NOT NULL AND auth.uid() = p_user_id THEN
    RETURN;
  END IF;
  RAISE EXCEPTION 'Acesso negado: o usuário informado não é o da sessão'
    USING ERRCODE = '42501';
END;
$$;

REVOKE ALL ON FUNCTION public.assert_self_or_service(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.assert_self_or_service(uuid) TO authenticated, service_role;

-- 2. Funções com p_user_id --------------------------------------------------

-- Era LANGUAGE sql; vira plpgsql só para poder chamar a guarda antes.
CREATE OR REPLACE FUNCTION public.sum_expenses_in_month(p_user_id uuid, p_month text)
RETURNS TABLE(sum numeric)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  PERFORM public.assert_self_or_service(p_user_id);
  RETURN QUERY
  SELECT COALESCE(SUM(e.amount), 0)::numeric
  FROM expenses e
  WHERE e.user_id = p_user_id
    AND to_char(e.date, 'YYYY-MM') = p_month;
END;
$$;

CREATE OR REPLACE FUNCTION public.get_billing_period(p_user_id uuid, p_reference_date date)
RETURNS TABLE(start_date date, end_date date)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_cycle_day integer;
  v_start_date date;
  v_end_date date;
  v_ref_day integer;
BEGIN
  PERFORM public.assert_self_or_service(p_user_id);

  -- Buscar dia do ciclo do usuário (default 1)
  SELECT COALESCE(billing_cycle_day, 1)
  INTO v_cycle_day
  FROM profiles
  WHERE id = p_user_id;

  -- Se não encontrou usuário, usar dia 1
  IF v_cycle_day IS NULL THEN
    v_cycle_day := 1;
  END IF;

  v_ref_day := EXTRACT(DAY FROM p_reference_date)::integer;

  IF v_ref_day >= v_cycle_day THEN
    -- Já passou o dia do ciclo: o ciclo começou neste mês
    v_start_date := date_trunc('month', p_reference_date)::date + (v_cycle_day - 1);
  ELSE
    -- Ainda não chegou: o ciclo começou no mês anterior
    v_start_date := (date_trunc('month', p_reference_date) - interval '1 month')::date + (v_cycle_day - 1);
  END IF;

  -- Fim do período: mesmo dia do mês seguinte (exclusivo)
  v_end_date := (v_start_date + interval '1 month')::date;

  RETURN QUERY SELECT v_start_date, v_end_date;
END;
$$;

CREATE OR REPLACE FUNCTION public.calculate_financial_health_score(p_user_id uuid, p_month text)
RETURNS TABLE(total_score integer, budget_score integer, quiz_score integer, consistency_score integer, savings_score integer)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_total_expenses NUMERIC;
  v_monthly_goal NUMERIC;
  v_budget_adherence INTEGER := 0;
  v_quiz_performance INTEGER := 0;
  v_consistency INTEGER := 0;
  v_savings INTEGER := 0;
  v_total INTEGER := 0;
  v_expense_count INTEGER;
  v_quiz_correct_count INTEGER;
  v_quiz_total_count INTEGER;
BEGIN
  PERFORM public.assert_self_or_service(p_user_id);

  -- Calculate budget adherence (40 points max)
  SELECT COALESCE(SUM(e.amount), 0), COALESCE(mg.total_limit, 0)
  INTO v_total_expenses, v_monthly_goal
  FROM expenses e
  LEFT JOIN monthly_goals mg ON mg.user_id = e.user_id AND mg.month = p_month
  WHERE e.user_id = p_user_id
    AND to_char(e.date, 'YYYY-MM') = p_month
  GROUP BY mg.total_limit;

  IF v_monthly_goal > 0 THEN
    IF v_total_expenses <= v_monthly_goal THEN
      v_budget_adherence := 40;
    ELSIF v_total_expenses <= v_monthly_goal * 1.1 THEN
      v_budget_adherence := 30;
    ELSIF v_total_expenses <= v_monthly_goal * 1.2 THEN
      v_budget_adherence := 20;
    ELSIF v_total_expenses <= v_monthly_goal * 1.3 THEN
      v_budget_adherence := 10;
    ELSE
      v_budget_adherence := 0;
    END IF;
  END IF;

  -- Calculate quiz performance (20 points max)
  SELECT
    COUNT(*) FILTER (WHERE is_correct = true),
    COUNT(*)
  INTO v_quiz_correct_count, v_quiz_total_count
  FROM quiz_responses
  WHERE user_id = p_user_id;

  IF v_quiz_total_count > 0 THEN
    v_quiz_performance := LEAST(20, ROUND((v_quiz_correct_count::NUMERIC / v_quiz_total_count) * 20));
  END IF;

  -- Calculate consistency (20 points max)
  SELECT COUNT(DISTINCT DATE_TRUNC('day', date))
  INTO v_expense_count
  FROM expenses
  WHERE user_id = p_user_id
    AND to_char(date, 'YYYY-MM') = p_month;

  IF v_expense_count >= 20 THEN
    v_consistency := 20;
  ELSIF v_expense_count >= 15 THEN
    v_consistency := 15;
  ELSIF v_expense_count >= 10 THEN
    v_consistency := 10;
  ELSIF v_expense_count >= 5 THEN
    v_consistency := 5;
  END IF;

  -- Calculate savings potential (20 points max)
  IF v_monthly_goal > 0 AND v_total_expenses < v_monthly_goal THEN
    v_savings := LEAST(20, ROUND(((v_monthly_goal - v_total_expenses) / v_monthly_goal) * 20));
  END IF;

  v_total := v_budget_adherence + v_quiz_performance + v_consistency + v_savings;

  RETURN QUERY SELECT v_total, v_budget_adherence, v_quiz_performance, v_consistency, v_savings;
END;
$$;

-- 3. Quem pode executar -----------------------------------------------------
-- `GRANT ALL ON ALL ROUTINES ... TO anon` (20260816140000) e o grant padrão a
-- PUBLIC deixavam tudo chamável sem login. Nenhuma dessas funções é para
-- visitante anônimo.

-- 3a. Chamadas pelo app com usuário logado: só perdem PUBLIC/anon.
REVOKE EXECUTE ON FUNCTION public.get_billing_period(uuid, date) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.calculate_financial_health_score(uuid, text) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.upsert_monthly_goals(uuid, text[], numeric) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.get_unlock_progress() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_billing_period(uuid, date) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.calculate_financial_health_score(uuid, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.upsert_monthly_goals(uuid, text[], numeric) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_unlock_progress() TO authenticated, service_role;

-- 3b. Só servidor: `sum_expenses_in_month` é usada por notify-goal-threshold
-- (service role); o frontend não a chama.
REVOKE EXECUTE ON FUNCTION public.sum_expenses_in_month(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.sum_expenses_in_month(uuid, text) TO service_role;

-- 3c. Funções de trigger e internas: o trigger dispara independentemente de
-- EXECUTE, então ninguém precisa chamá-las por RPC.
REVOKE EXECUTE ON FUNCTION public.audit_accounts() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.audit_categories() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.audit_category_goals() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.audit_expenses() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.create_default_accounts() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.update_updated_at_column() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.check_scheduled_exports() FROM PUBLIC, anon, authenticated;
-- Chamadas só de dentro dos triggers de auditoria (SECURITY DEFINER, rodam
-- como o dono), nunca pelo cliente.
REVOKE EXECUTE ON FUNCTION public.create_audit_log(text, text, uuid, jsonb, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.create_audit_log(text, text, uuid, jsonb, jsonb, uuid) FROM PUBLIC, anon, authenticated;
