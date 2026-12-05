import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.76.1";

import { corsHeaders } from '../_shared/cors.ts';
import {
  billingPeriodFor,
  todayInSaoPaulo,
} from '../_shared/billingPeriod.ts';
import { goalAlert } from '../_shared/goalAlert.ts';

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    // Disparada só pelo pg_cron: não há usuário para autenticar, a prova é o
    // segredo compartilhado. Sem segredo configurado, falha fechada.
    const cronSecret = Deno.env.get('CRON_SECRET');
    if (!cronSecret) {
      console.error('CRON_SECRET environment variable is not configured');
      return json({ error: 'Erro de configuração do servidor' }, 500);
    }
    if (req.headers.get('X-Cron-Secret') !== cronSecret) {
      console.error('Unauthorized access attempt to notify-goal-threshold');
      return json({ error: 'Não autorizado' }, 401);
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const supabase = createClient(supabaseUrl, supabaseServiceKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const today = todayInSaoPaulo();

    // Todo mundo que pode ter meta: a do ciclo (`monthly_goals`) ou, na falta
    // dela, a do perfil — a mesma regra do Dashboard.
    const { data: profiles, error: profilesError } = await supabase
      .from('profiles')
      .select('id, billing_cycle_day, monthly_goal');
    if (profilesError) throw profilesError;

    let goalsChecked = 0;
    let notificationsCreated = 0;
    let pushesSent = 0;

    for (const profile of profiles ?? []) {
      try {
        // Ciclo de faturamento DESTE usuário, não mês civil.
        const cycle = billingPeriodFor(profile.billing_cycle_day, today);

        const { data: goal } = await supabase
          .from('monthly_goals')
          .select('total_limit')
          .eq('user_id', profile.id)
          .eq('month', cycle.label)
          .maybeSingle();

        const limit = Number(goal?.total_limit ?? profile.monthly_goal ?? 0);
        if (!(limit > 0)) continue;
        goalsChecked++;

        const { data: expenses, error: expensesError } = await supabase
          .from('expenses')
          .select('amount')
          .eq('user_id', profile.id)
          .gte('date', cycle.start)
          .lt('date', cycle.end);
        if (expensesError) throw expensesError;

        const spent = (expenses ?? []).reduce((sum, e) => sum + Number(e.amount), 0);
        const alert = goalAlert(spent, limit);
        if (!alert) continue;

        // O índice único (user_id, type, ref_month) faz cada limiar avisar uma
        // vez por ciclo: a segunda tentativa volta 23505 e não gera push.
        const { error: notifError } = await supabase.from('notifications').insert({
          user_id: profile.id,
          type: alert.type,
          ref_month: cycle.label,
          payload: {
            month: cycle.label,
            cycle_start: cycle.start,
            cycle_end: cycle.end,
            limit,
            spent,
            percentage: alert.percentage,
            title: alert.title,
            body: alert.body,
          },
          read: false,
        });

        if (notifError?.code === '23505') continue;
        if (notifError) {
          console.error(`Erro ao criar notificação para ${profile.id}:`, notifError);
          continue;
        }
        notificationsCreated++;

        // send-push-notification aceita o segredo do cron. O Authorization com
        // a service key é só para passar no gate de JWT da plataforma.
        const push = await fetch(`${supabaseUrl}/functions/v1/send-push-notification`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Cron-Secret': cronSecret,
            Authorization: `Bearer ${supabaseServiceKey}`,
          },
          body: JSON.stringify({
            user_id: profile.id,
            title: alert.title,
            body: alert.body,
            url: '/dashboard',
            tag: `goal-${alert.type}-${cycle.label}`,
            icon: '/icon-192.png',
            badge: '/icon-192.png',
            requireInteraction: alert.type === 'GOAL_100',
          }),
        });
        if (push.ok) {
          pushesSent++;
        } else {
          console.error(`Push para ${profile.id} respondeu ${push.status}: ${await push.text()}`);
        }
      } catch (userError) {
        console.error(`Erro ao processar usuário ${profile.id}:`, userError);
      }
    }

    console.log(
      `Metas conferidas: ${goalsChecked}; notificações: ${notificationsCreated}; pushes: ${pushesSent}`,
    );
    return json({ message: 'Processo concluído', goalsChecked, notificationsCreated, pushesSent });
  } catch (error: unknown) {
    console.error('Erro no processamento:', error);
    return json({ error: error instanceof Error ? error.message : String(error) }, 500);
  }
});
