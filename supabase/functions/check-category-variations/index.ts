import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.76.1";

import { corsHeaders } from '../_shared/cors.ts';
import {
  billingPeriodFor,
  previousBillingPeriod,
  todayInSaoPaulo,
} from '../_shared/billingPeriod.ts';
import { categoryIncreases } from '../_shared/goalAlert.ts';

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
      console.error('Unauthorized access attempt to check-category-variations');
      return json({ error: 'Não autorizado' }, 401);
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const supabase = createClient(supabaseUrl, supabaseServiceKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const today = todayInSaoPaulo();

    const { data: profiles, error: profilesError } = await supabase
      .from('profiles')
      .select('id, billing_cycle_day');
    if (profilesError) throw profilesError;

    type Row = { amount: number; category_id: string | null; categories?: { name: string } | null };
    const totalsByCategory = (rows: Row[]) => {
      const totals: Record<string, { total: number; name: string }> = {};
      for (const row of rows) {
        const id = row.category_id || 'uncategorized';
        totals[id] ??= { total: 0, name: row.categories?.name || 'Sem categoria' };
        totals[id].total += Number(row.amount);
      }
      return totals;
    };

    let usersChecked = 0;
    let alertsCreated = 0;

    for (const profile of profiles ?? []) {
      try {
        // Ciclo de faturamento do usuário, não mês civil — a mesma régua do
        // Dashboard e dos Relatórios.
        const cycle = billingPeriodFor(profile.billing_cycle_day, today);
        const previous = previousBillingPeriod(profile.billing_cycle_day, cycle);

        const expensesIn = async (start: string, end: string) => {
          const { data, error } = await supabase
            .from('expenses')
            .select('amount, category_id, categories(name)')
            .eq('user_id', profile.id)
            .gte('date', start)
            .lt('date', end);
          if (error) throw error;
          return (data ?? []) as unknown as Row[];
        };

        const [currentRows, previousRows] = await Promise.all([
          expensesIn(cycle.start, cycle.end),
          expensesIn(previous.start, previous.end),
        ]);
        if (currentRows.length === 0 || previousRows.length === 0) continue;
        usersChecked++;

        const increases = categoryIncreases(
          totalsByCategory(currentRows),
          totalsByCategory(previousRows),
        );

        for (const increase of increases) {
          // Índice único por (usuário, ciclo, categoria): um aviso por
          // categoria por ciclo, mesmo com o job rodando todo dia.
          const { error } = await supabase.from('notifications').insert({
            user_id: profile.id,
            type: 'category_variation',
            ref_month: cycle.label,
            payload: { type: 'increase', ...increase },
            read: false,
          });
          if (!error) alertsCreated++;
          else if (error.code !== '23505') {
            console.error(`Erro ao criar alerta de variação para ${profile.id}:`, error);
          }
        }
      } catch (userError) {
        console.error(`Erro ao processar usuário ${profile.id}:`, userError);
      }
    }

    console.log(`Variação por categoria: ${usersChecked} usuários, ${alertsCreated} alertas`);
    return json({ success: true, usersChecked, alertsCreated });
  } catch (error: unknown) {
    console.error('Error checking category variations:', error);
    return json({ success: false, error: error instanceof Error ? error.message : String(error) }, 500);
  }
});
