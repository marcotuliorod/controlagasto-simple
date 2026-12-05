import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.76.1";
import { AIServiceError, bearerToken, callAIService } from '../_shared/aiService.ts';

import { corsHeaders } from '../_shared/cors.ts';
import { withTiming } from '../_shared/timing.ts';
import {
  billingPeriodFor,
  describePeriod,
  previousBillingPeriod,
  todayInSaoPaulo,
} from '../_shared/billingPeriod.ts';

serve(withTiming('generate-insights', async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const authHeader = req.headers.get('Authorization');
    if (!authHeader?.startsWith('Bearer ')) {
      return new Response(
        JSON.stringify({ error: 'Missing authorization header' }),
        { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const token = authHeader.replace("Bearer ", "");
    
    // Create service client for token verification
    const serviceClient = createClient(supabaseUrl, supabaseServiceKey, {
      auth: { persistSession: false }
    });
    
    // Properly verify JWT using Supabase auth
    const { data: userData, error: authError } = await serviceClient.auth.getUser(token);
    
    if (authError || !userData?.user) {
      console.error("❌ Auth verification failed:", authError);
      return new Response(
        JSON.stringify({ error: "Token inválido" }),
        { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }
    
    const userId = userData.user.id;
    console.log(`✅ User verified. User ID: ${userId}`);

    // Create user-scoped client for RLS
    const supabase = createClient(supabaseUrl, supabaseServiceKey, {
      global: { headers: { Authorization: authHeader } },
      auth: { persistSession: false }
    });

    // Ciclo de faturamento do usuário, não mês civil: a mesma régua do
    // Dashboard e dos Relatórios. Antes o insight comparava meses civis e
    // contradizia os números da tela para quem fecha o ciclo fora do dia 1.
    const { data: profile } = await supabase
      .from("profiles")
      .select("billing_cycle_day, monthly_goal")
      .eq("id", userId)
      .maybeSingle();

    const cycle = billingPeriodFor(profile?.billing_cycle_day, todayInSaoPaulo());
    const previousCycle = previousBillingPeriod(profile?.billing_cycle_day, cycle);
    // Chave de `monthly_goals.month` e `category_goals.month`.
    const currentMonth = cycle.label;
    const cycleDescription = describePeriod(cycle);

    console.log(`📊 Generating insights for user ${userId}`);

    // As quatro leituras são independentes: em paralelo, a latência da
    // function cai de quatro idas ao banco em série para uma. E só as colunas
    // que o cálculo usa — antes vinha `*` de despesas e categorias.
    const expenseColumns = "amount, categories:categories!left(name, icon)";
    const [
      { data: currentExpenses },
      { data: previousExpenses },
      { data: goal },
      { data: categoryGoals },
    ] = await Promise.all([
      supabase
        .from("expenses")
        .select(expenseColumns)
        .eq("user_id", userId)
        .gte("date", cycle.start)
        .lt("date", cycle.end),
      supabase
        .from("expenses")
        .select("amount")
        .eq("user_id", userId)
        .gte("date", previousCycle.start)
        .lt("date", previousCycle.end),
      supabase
        .from("monthly_goals")
        .select("total_limit")
        .eq("user_id", userId)
        .eq("month", currentMonth)
        .maybeSingle(),
      supabase
        .from("category_goals")
        .select("limit_amount, category:categories(name)")
        .eq("user_id", userId)
        .eq("month", currentMonth),
    ]);

    // Calculate statistics
    const currentTotal = (currentExpenses || []).reduce((sum, exp) => sum + Number(exp.amount), 0);
    const previousTotal = (previousExpenses || []).reduce((sum, exp) => sum + Number(exp.amount), 0);
    
    const categoryTotals = new Map<string, { name: string; total: number; icon: string }>();
    (currentExpenses || []).forEach(exp => {
      const catName = exp.categories?.name || "Outros";
      const catIcon = exp.categories?.icon || "💰";
      if (!categoryTotals.has(catName)) {
        categoryTotals.set(catName, { name: catName, total: 0, icon: catIcon });
      }
      categoryTotals.get(catName)!.total += Number(exp.amount);
    });

    const topCategories = Array.from(categoryTotals.values())
      .sort((a, b) => b.total - a.total)
      .slice(0, 3);

    // Prepare context for AI
    // Mesma regra do Dashboard: meta do ciclo; sem ela, a do perfil (a que o
    // usuário informou no onboarding).
    const monthlyGoalValue = Number(goal?.total_limit ?? profile?.monthly_goal ?? 0);
    const goalProgress = monthlyGoalValue > 0 ? (currentTotal / monthlyGoalValue * 100) : 0;
    const monthVariation = previousTotal > 0 ? ((currentTotal - previousTotal) / previousTotal * 100) : 0;

    const context = {
      currentMonth: currentMonth,
      cycleStart: cycle.start,
      cycleEnd: cycle.end,
      currentTotal: currentTotal.toFixed(2),
      previousTotal: previousTotal.toFixed(2),
      monthVariation: monthVariation.toFixed(1),
      monthlyGoal: monthlyGoalValue.toFixed(2),
      goalProgress: goalProgress.toFixed(1),
      topCategories: topCategories.map(c => ({
        name: c.name,
        total: c.total.toFixed(2),
        icon: c.icon
      })),
      categoryGoals: (categoryGoals || []).map(cg => ({
        category: cg.category?.name,
        limit: Number(cg.limit_amount).toFixed(2),
        spent: (categoryTotals.get(cg.category?.name || "")?.total || 0).toFixed(2)
      })),
      totalExpenses: currentExpenses?.length || 0
    };

    // A geração roda no serviço de IA (services/ai). Ele já valida e limita
    // os insights e mantém o fallback determinístico local caso o modelo
    // falhe — o mesmo comportamento que existia aqui, só que testado.
    // O payload vai com números; `context` segue com strings formatadas para
    // não alterar o contrato que o frontend já consome.
    const { insights: generated, fallback } = await callAIService<{ insights: unknown[]; fallback: boolean }>(
      '/v1/insights',
      {
        // O serviço usa este texto no prompt ("ciclo de 05/11 a 04/12") e na
        // chave do cache, então ciclo novo = insight novo.
        currentMonth: cycleDescription,
        currentTotal,
        previousTotal,
        monthVariation: Number(monthVariation.toFixed(1)),
        monthlyGoal: monthlyGoalValue,
        goalProgress: Number(goalProgress.toFixed(1)),
        totalExpenses: currentExpenses?.length || 0,
        topCategories: topCategories.map((c) => ({ name: c.name, total: c.total, icon: c.icon })),
        categoryGoals: (categoryGoals || []).map((cg) => ({
          category: cg.category?.name ?? 'Sem categoria',
          limit: Number(cg.limit_amount),
          spent: categoryTotals.get(cg.category?.name || '')?.total || 0,
        })),
      },
      bearerToken(authHeader),
      // O serviço tem teto de 30 s e fallback local (INSIGHTS_TOTAL_MS).
      40_000,
    );

    // `fallback` = os insights vieram do cálculo local, porque o modelo falhou
    // ou não respondeu nada aproveitável. O app avisa o usuário em vez de
    // apresentar isso como resposta da IA.
    const insights = { insights: generated, fallback: fallback === true };

    return new Response(
      JSON.stringify({ success: true, ...insights, context }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );

  } catch (error) {
    console.error('❌ Error:', error);
    if (error instanceof AIServiceError) {
      return new Response(
        JSON.stringify({ error: error.publicMessage }),
        { status: error.status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }
    return new Response(
      JSON.stringify({ error: error instanceof Error ? error.message : 'Unknown error' }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
}));
