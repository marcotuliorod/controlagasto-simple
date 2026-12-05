import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

import { corsHeaders } from '../_shared/cors.ts';

interface CategoryExpense {
  amount: number;
  category_id: string | null;
  categories?: { name: string; color: string } | null;
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      throw new Error('Missing authorization header');
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const supabaseKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const supabase = createClient(supabaseUrl, supabaseKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false
      }
    });

    const token = authHeader.replace('Bearer ', '');
    const { data: { user }, error: userError } = await supabase.auth.getUser(token);
    
    if (userError || !user) {
      throw new Error('Invalid user token');
    }

    console.log('Checking category variations for user:', user.id);

    // Ciclo de faturamento do usuário, não mês civil — a mesma régua do
    // Dashboard e dos Relatórios. Antes esta função comparava meses civis e o
    // alerta contradizia os números da tela para quem fecha o ciclo no dia 10.
    const now = new Date();
    // "Hoje" no fuso do usuário: depois das 21h o UTC já está no dia seguinte.
    const today = now.toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
    const period = async (reference: string) => {
      const { data, error } = await supabase
        .rpc('get_billing_period', { p_user_id: user.id, p_reference_date: reference })
        .single();
      if (error || !data) throw error ?? new Error('Período de faturamento indisponível');
      return data as { start_date: string; end_date: string };
    };
    const currentCycle = await period(today);
    const dayBefore = new Date(`${currentCycle.start_date}T12:00:00Z`);
    dayBefore.setUTCDate(dayBefore.getUTCDate() - 1);
    const previousCycle = await period(dayBefore.toISOString().slice(0, 10));

    const currentMonthStart = currentCycle.start_date;
    const currentMonthEnd = currentCycle.end_date;
    const previousMonthStart = previousCycle.start_date;
    const previousMonthEnd = previousCycle.end_date;

    // Fetch current month expenses
    const { data: currentExpenses, error: currentError } = await supabase
      .from('expenses')
      .select('amount, category_id, categories(name, color)')
      .eq('user_id', user.id)
      .gte('date', currentMonthStart)
      .lt('date', currentMonthEnd);

    if (currentError) throw currentError;

    // Fetch previous month expenses
    const { data: previousExpenses, error: previousError } = await supabase
      .from('expenses')
      .select('amount, category_id, categories(name, color)')
      .eq('user_id', user.id)
      .gte('date', previousMonthStart)
      .lt('date', previousMonthEnd);

    if (previousError) throw previousError;

    // Calculate totals by category
    const calculateCategoryTotals = (expenses: CategoryExpense[]) => {
      const totals: Record<string, { total: number; name: string; color: string }> = {};
      expenses?.forEach(exp => {
        const catId = exp.category_id || 'uncategorized';
        if (!totals[catId]) {
          totals[catId] = {
            total: 0,
            name: exp.categories?.name || 'Sem categoria',
            color: exp.categories?.color || '#6b7280'
          };
        }
        totals[catId].total += Number(exp.amount);
      });
      return totals;
    };

    const currentTotals = calculateCategoryTotals(currentExpenses || []);
    const previousTotals = calculateCategoryTotals(previousExpenses || []);

    // Find significant variations (>20%)
    const alerts = [];
    const allCategories = new Set([...Object.keys(currentTotals), ...Object.keys(previousTotals)]);

    for (const catId of allCategories) {
      const current = currentTotals[catId]?.total || 0;
      const previous = previousTotals[catId]?.total || 0;

      if (previous === 0 && current > 0) {
        // New category spending
        alerts.push({
          type: 'new_category',
          category_id: catId,
          category_name: currentTotals[catId].name,
          current_amount: current,
          variation_percent: 100
        });
      } else if (previous > 0) {
        const variation = ((current - previous) / previous) * 100;
        
        if (Math.abs(variation) >= 20) {
          alerts.push({
            type: variation > 0 ? 'increase' : 'decrease',
            category_id: catId,
            category_name: currentTotals[catId]?.name || previousTotals[catId].name,
            current_amount: current,
            previous_amount: previous,
            variation_percent: variation
          });
        }
      }
    }

    // Create notifications for significant alerts
    const notifications = alerts.map(alert => ({
      user_id: user.id,
      type: 'category_variation',
      payload: alert,
      ref_month: now.toISOString().slice(0, 7),
      created_at: new Date().toISOString()
    }));

    if (notifications.length > 0) {
      const { error: notifError } = await supabase
        .from('notifications')
        .insert(notifications);

      if (notifError) {
        console.error('Error creating notifications:', notifError);
      }
    }

    console.log(`Created ${notifications.length} variation alerts for user ${user.id}`);

    return new Response(
      JSON.stringify({ 
        success: true, 
        alerts_created: notifications.length,
        alerts 
      }),
      { 
        headers: { 
          ...corsHeaders, 
          'Content-Type': 'application/json' 
        } 
      }
    );

  } catch (error) {
    console.error('Error checking category variations:', error);
    return new Response(
      JSON.stringify({ success: false, error: String(error) }),
      { 
        headers: { 
          ...corsHeaders, 
          'Content-Type': 'application/json' 
        },
        status: 500 
      }
    );
  }
});