-- Alertas de meta e de variação por categoria passam a rodar de verdade.
--
-- `notify-goal-threshold` existia desde 10/2025 mas nada a chamava: nenhum job
-- de cron, nenhum trigger, nenhuma chamada do app. O alerta de meta por push
-- nunca disparou. `check-category-variations` só rodava por um hook que
-- nenhuma tela usava. As duas functions agora são disparadas por cron, uma vez
-- por dia, e usam o ciclo de faturamento de cada usuário.

-- 1. Um aviso por limiar por ciclo ------------------------------------------
-- O índice antigo cobria só GOAL_80; GOAL_100 podia repetir a cada execução.
DROP INDEX IF EXISTS public.idx_notifications_unique_goal_80;
CREATE UNIQUE INDEX IF NOT EXISTS idx_notifications_unique_goal_alert
  ON public.notifications (user_id, type, ref_month)
  WHERE type IN ('GOAL_80', 'GOAL_100');

-- Um aviso de variação por categoria por ciclo.
CREATE UNIQUE INDEX IF NOT EXISTS idx_notifications_unique_category_variation
  ON public.notifications (user_id, ref_month, (payload ->> 'category_id'))
  WHERE type = 'category_variation';

-- 2. Função morta -----------------------------------------------------------
-- `sum_expenses_in_month` somava por mês civil e só `notify-goal-threshold` a
-- usava; a function agora soma pelo ciclo, direto em `expenses`.
DROP FUNCTION IF EXISTS public.sum_expenses_in_month(uuid, text);

-- 3. Jobs diários -----------------------------------------------------------
-- 12:00 UTC = 9h em Brasília. Só acordam a function se entrou despesa nas
-- últimas 25 h: sem gasto novo nenhum limiar muda, e cada chamada à toa é um
-- cold start (mesma guarda do job de exportações em 20261205010000).
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'notify-goal-threshold-daily') THEN
    PERFORM cron.unschedule('notify-goal-threshold-daily');
  END IF;
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'check-category-variations-daily') THEN
    PERFORM cron.unschedule('check-category-variations-daily');
  END IF;
END;
$$;

SELECT cron.schedule(
  'notify-goal-threshold-daily',
  '0 12 * * *',
  $$
    SELECT public.invoke_edge_function('notify-goal-threshold')
     WHERE EXISTS (
       SELECT 1 FROM public.expenses
        WHERE created_at > now() - interval '25 hours'
     );
  $$
);

SELECT cron.schedule(
  'check-category-variations-daily',
  '5 12 * * *',
  $$
    SELECT public.invoke_edge_function('check-category-variations')
     WHERE EXISTS (
       SELECT 1 FROM public.expenses
        WHERE created_at > now() - interval '25 hours'
     );
  $$
);
