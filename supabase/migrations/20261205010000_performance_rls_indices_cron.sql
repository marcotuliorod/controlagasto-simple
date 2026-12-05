-- Performance do banco: achados do Performance Advisor do Supabase (05/12/2026).
--
-- Nada aqui muda quem enxerga o quê. As políticas continuam com a mesma
-- condição; só a forma de avaliar muda.

-- 1. RLS: `auth.uid()` -> `(select auth.uid())`  (lint 0003 auth_rls_initplan)
--
-- Escrito como `auth.uid() = user_id`, o Postgres reavalia a função para CADA
-- linha examinada. Dentro de um sub-select ela vira InitPlan: avaliada uma vez
-- por consulta. Com 78 despesas isso não aparece; com alguns milhares por
-- usuário, é a diferença entre um scan barato e um que chama a função milhares
-- de vezes. Recomendação oficial:
-- https://supabase.com/docs/guides/database/postgres/row-level-security#call-functions-with-select
--
-- Feito em laço sobre pg_policies, e não reescrevendo 60 políticas à mão, para
-- a condição sair idêntica à que está no banco e não depender de transcrição.
-- Idempotente: política já reescrita (contém "SELECT auth.uid()") é pulada.
DO $$
DECLARE
  pol record;
  new_qual text;
  new_check text;
  stmt text;
BEGIN
  FOR pol IN
    SELECT schemaname, tablename, policyname, qual, with_check
      FROM pg_policies
     WHERE schemaname = 'public'
       AND (
         (qual ~ 'auth\.uid\(\)' AND qual !~* 'select auth\.uid\(\)')
         OR (with_check ~ 'auth\.uid\(\)' AND with_check !~* 'select auth\.uid\(\)')
       )
  LOOP
    new_qual  := regexp_replace(pol.qual,       'auth\.uid\(\)', '(select auth.uid())', 'g');
    new_check := regexp_replace(pol.with_check, 'auth\.uid\(\)', '(select auth.uid())', 'g');

    stmt := format('ALTER POLICY %I ON %I.%I', pol.policyname, pol.schemaname, pol.tablename);
    IF new_qual IS NOT NULL THEN
      stmt := stmt || format(' USING (%s)', new_qual);
    END IF;
    IF new_check IS NOT NULL THEN
      stmt := stmt || format(' WITH CHECK (%s)', new_check);
    END IF;

    EXECUTE stmt;
  END LOOP;
END;
$$;

-- 2. Chaves estrangeiras sem índice  (lint 0001 unindexed_foreign_keys)
--
-- Sem índice na coluna da FK, todo DELETE no lado referenciado faz seq scan na
-- tabela filha — e `delete-account` apaga o usuário inteiro em cascata.
CREATE INDEX IF NOT EXISTS idx_categories_user_id
  ON public.categories (user_id);
CREATE INDEX IF NOT EXISTS idx_chat_conversations_user_id
  ON public.chat_conversations (user_id);
CREATE INDEX IF NOT EXISTS idx_chat_messages_user_id
  ON public.chat_messages (user_id);
CREATE INDEX IF NOT EXISTS idx_expenses_transfer_to_account_id
  ON public.expenses (transfer_to_account_id) WHERE transfer_to_account_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_recurring_expenses_account_id
  ON public.recurring_expenses (account_id);
CREATE INDEX IF NOT EXISTS idx_recurring_expenses_category_id
  ON public.recurring_expenses (category_id);
CREATE INDEX IF NOT EXISTS idx_saved_filters_user_id
  ON public.saved_filters (user_id);
CREATE INDEX IF NOT EXISTS idx_user_content_progress_content_id
  ON public.user_content_progress (content_id);

-- 3. Índices duplicados em monthly_goals  (lint 0009 duplicate_index)
--
-- Três índices únicos idênticos em (user_id, month): cada INSERT/UPDATE paga
-- os três. Fica o da criação da tabela (monthly_goals_user_id_month_key), que
-- é o que o `onConflict: "user_id,month"` do app usa por coluna, não por nome.
-- Os outros dois só caem se o original existir — num banco em que ele falte,
-- nada é removido e a unicidade continua garantida.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conname = 'monthly_goals_user_id_month_key'
       AND conrelid = 'public.monthly_goals'::regclass
  ) THEN
    ALTER TABLE public.monthly_goals DROP CONSTRAINT IF EXISTS unique_user_month;
    DROP INDEX IF EXISTS public.uq_monthly_goals_user_month;
  END IF;
END;
$$;

-- 4. Cron de exportações só chama a edge function quando há o que exportar
--
-- O job rodava de hora em hora e acordava `process-scheduled-exports` mesmo
-- com zero exportações cadastradas: 24 cold starts por dia, de 2 a 10 s cada
-- (function_edge_logs, 04/12), mais o tráfego do pg_net, para responder
-- "0 exports". A checagem agora é uma consulta local antes da chamada.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'process-scheduled-exports-hourly') THEN
    PERFORM cron.unschedule('process-scheduled-exports-hourly');
  END IF;
END;
$$;

SELECT cron.schedule(
  'process-scheduled-exports-hourly',
  '0 * * * *',
  $$
    SELECT public.invoke_edge_function('process-scheduled-exports')
     WHERE EXISTS (
       SELECT 1 FROM public.scheduled_exports
        WHERE is_active AND next_run_at <= now()
     );
  $$
);
