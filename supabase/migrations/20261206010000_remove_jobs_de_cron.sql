-- Redução de escopo (12/2026): saem recorrentes, exportações agendadas,
-- alertas de meta e de variação por categoria, e com eles as edge functions
-- que os jobs chamavam. Os jobs saem ANTES das functions, para nenhum deles
-- chamar um endereço que já não existe.
--
-- Só remove agendamento. Tabelas, funções SQL e as extensões pg_cron/pg_net
-- ficam para a migration de limpeza do banco, depois do backup.

DO $$
DECLARE
  nome text;
BEGIN
  IF to_regnamespace('cron') IS NULL THEN
    RETURN;
  END IF;

  FOREACH nome IN ARRAY ARRAY[
    'process-recurring-expenses-daily',
    'process-scheduled-exports-hourly',
    'notify-goal-threshold-daily',
    'check-category-variations-daily'
  ] LOOP
    IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = nome) THEN
      PERFORM cron.unschedule(nome);
    END IF;
  END LOOP;
END
$$;
