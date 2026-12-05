import { test, expect, type Page } from '@playwright/test';
import { waitForPageLoad } from './fixtures/test-data';

/**
 * Isolamento das funções SECURITY DEFINER chamáveis por RPC.
 *
 * Até dez/2026, `calculate_financial_health_score` e `get_billing_period`
 * (e a já removida `sum_expenses_in_month`) aceitavam o `p_user_id` de qualquer pessoa, inclusive
 * sem login: bastava a chave pública (que vai no bundle) e o UUID da vítima.
 * O RLS não cobre esse caminho, porque SECURITY DEFINER roda como o dono.
 * A migration 20261205200000 fechou; este spec impede a volta.
 */

const SUPABASE_URL = process.env.VITE_SUPABASE_URL;
const PUBLISHABLE_KEY = process.env.VITE_SUPABASE_PUBLISHABLE_KEY;

// Um UUID bem formado que não é o do usuário da suíte.
const OUTRO_USUARIO = '00000000-0000-4000-8000-000000000001';

async function sessaoDoApp(page: Page): Promise<{ token: string; userId: string }> {
  await page.goto('/dashboard');
  await waitForPageLoad(page);
  const sessao = await page.evaluate(() => {
    const chave = Object.keys(localStorage).find((k) => k.endsWith('-auth-token'));
    return chave ? JSON.parse(localStorage.getItem(chave)!) : null;
  });
  expect(sessao?.access_token, 'sessão do Supabase no localStorage').toBeTruthy();
  return { token: sessao.access_token, userId: sessao.user.id };
}

test.describe('RPC: isolamento por usuário', () => {
  test.use({ storageState: 'artifacts/e2e/.auth/user.json' });
  test.skip(!SUPABASE_URL || !PUBLISHABLE_KEY, 'precisa de VITE_SUPABASE_URL e da chave pública no ambiente');

  const rpc = (page: Page, fn: string, body: unknown, token?: string) =>
    page.request.post(`${SUPABASE_URL}/rest/v1/rpc/${fn}`, {
      headers: {
        apikey: PUBLISHABLE_KEY!,
        Authorization: `Bearer ${token ?? PUBLISHABLE_KEY}`,
        'Content-Type': 'application/json',
      },
      data: body,
    });

  test('visitante sem login não executa nenhuma das funções', async ({ page }) => {
    const { userId } = await sessaoDoApp(page);
    const mes = new Date().toISOString().slice(0, 7);
    const hoje = new Date().toISOString().slice(0, 10);

    const chamadas: Array<[string, unknown]> = [
      ['calculate_financial_health_score', { p_user_id: userId, p_month: mes }],
      ['get_billing_period', { p_user_id: userId, p_reference_date: hoje }],
      ['get_unlock_progress', {}],
      ['upsert_monthly_goals', { p_user_id: userId, p_months: [mes], p_limit: 1 }],
      ['get_cycle_summary', { p_reference_date: hoje }],
      ['get_cycle_summary', { p_reference_date: hoje, p_account_id: OUTRO_USUARIO }],
    ];
    for (const [fn, body] of chamadas) {
      const resposta = await rpc(page, fn, body);
      expect(resposta.ok(), `${fn} como anônimo deveria ser recusada`).toBe(false);
    }
  });

  test('usuário logado não lê dado de outro usuário', async ({ page }) => {
    const { token } = await sessaoDoApp(page);
    const mes = new Date().toISOString().slice(0, 7);
    const hoje = new Date().toISOString().slice(0, 10);

    const score = await rpc(page, 'calculate_financial_health_score', { p_user_id: OUTRO_USUARIO, p_month: mes }, token);
    expect(score.ok()).toBe(false);

    const ciclo = await rpc(page, 'get_billing_period', { p_user_id: OUTRO_USUARIO, p_reference_date: hoje }, token);
    expect(ciclo.ok()).toBe(false);

    // SECURITY INVOKER: a conta de outra pessoa passa pela RLS e não devolve nada.
    const resumo = await rpc(page, 'get_cycle_summary', { p_reference_date: hoje, p_account_id: OUTRO_USUARIO }, token);
    expect(resumo.ok()).toBe(true);
    const corpo = await resumo.json();
    expect(Number(corpo.total_spent)).toBe(0);
    expect(Number(corpo.income)).toBe(0);
    expect(corpo.by_category).toEqual([]);
  });

  test('usuário logado continua lendo o próprio dado', async ({ page }) => {
    const { token, userId } = await sessaoDoApp(page);
    const mes = new Date().toISOString().slice(0, 7);
    const hoje = new Date().toISOString().slice(0, 10);

    const score = await rpc(page, 'calculate_financial_health_score', { p_user_id: userId, p_month: mes }, token);
    expect(score.ok(), await score.text()).toBe(true);

    const ciclo = await rpc(page, 'get_billing_period', { p_user_id: userId, p_reference_date: hoje }, token);
    expect(ciclo.ok(), await ciclo.text()).toBe(true);
    const [periodo] = await ciclo.json();
    expect(periodo.start_date).toMatch(/^\d{4}-\d{2}-\d{2}$/);

    const progresso = await rpc(page, 'get_unlock_progress', {}, token);
    expect(progresso.ok(), await progresso.text()).toBe(true);

    // SECURITY INVOKER: só soma o que a RLS deixa este usuário ver.
    const resumo = await rpc(page, 'get_cycle_summary', { p_reference_date: hoje, p_account_id: null }, token);
    expect(resumo.ok(), await resumo.text()).toBe(true);
    const corpo = await resumo.json();
    expect(corpo.start_date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(Array.isArray(corpo.by_category)).toBe(true);
  });
});
