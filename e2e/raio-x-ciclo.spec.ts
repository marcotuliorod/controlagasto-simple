import { test, expect, type Page } from '@playwright/test';
import { waitForPageLoad } from './fixtures/test-data';

/**
 * Raio-X por ciclo (issue #124, critério 2 da versão enxuta): com o ciclo no
 * dia 1 e no dia 10, o gasto do Raio-X bate com a lista de Gastos do mesmo
 * ciclo, e o Raio-X abre no ciclo da última importação, não no de hoje.
 *
 * Os lançamentos caem num ano sorteado entre 2001 e 2018: nenhum outro teste
 * grava lá, então os totais do ciclo são só os deste arquivo. O dia do ciclo
 * muda pelo REST com a sessão do próprio app e volta para 1 no fim.
 */

const SUPABASE_URL = process.env.VITE_SUPABASE_URL;
const PUBLISHABLE_KEY = process.env.VITE_SUPABASE_PUBLISHABLE_KEY;

function tokenUnico(): string {
  let token = '';
  while (token.length < 12) token += Math.random().toString(36).replace(/[^a-z]/g, '');
  return token.slice(0, 12).toUpperCase();
}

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

async function diaDoCiclo(page: Page, sessao: { token: string; userId: string }, dia: number) {
  const resposta = await page.request.patch(`${SUPABASE_URL}/rest/v1/profiles?id=eq.${sessao.userId}`, {
    headers: {
      apikey: PUBLISHABLE_KEY!,
      Authorization: `Bearer ${sessao.token}`,
      'Content-Type': 'application/json',
      Prefer: 'return=minimal',
    },
    data: { billing_cycle_day: dia },
  });
  expect(resposta.ok(), `billing_cycle_day=${dia}`).toBe(true);
}

const numeros = (page: Page) => page.getByRole('region', { name: 'Números do ciclo' });

/** Abre a lista pelo link do Raio-X e confere quantidade e total. */
async function listaDoCiclo(page: Page, esperado: string) {
  await page.getByRole('link', { name: 'Ver os gastos do ciclo' }).click();
  await page.waitForURL(/\/expenses\?de=/, { timeout: 15000 });
  await waitForPageLoad(page);
  await expect(page.getByText(esperado, { exact: true })).toBeVisible({ timeout: 15000 });
}

test.describe('Raio-X por ciclo', () => {
  test.use({ storageState: 'artifacts/e2e/.auth/user.json' });
  test.skip(!SUPABASE_URL || !PUBLISHABLE_KEY, 'precisa de VITE_SUPABASE_URL e da chave pública no ambiente');

  test('dia 1 e dia 10: Raio-X e lista batem no mesmo ciclo', async ({ page }) => {
    const sessao = await sessaoDoApp(page);
    const token = tokenUnico();
    const ano = 2001 + Math.floor(Math.random() * 18);

    await diaDoCiclo(page, sessao, 1);
    try {
      const csv = [
        'Data;Historico;Valor',
        `09/03/${ano};${token} LOJA A;-11,00`,
        `10/03/${ano};${token} LOJA B;-22,00`,
        `09/04/${ano};${token} LOJA C;-44,00`,
        `10/04/${ano};${token} LOJA D;-88,00`,
      ].join('\n');

      await page.goto('/import-transactions');
      await waitForPageLoad(page);
      await expect(page.getByRole('combobox')).not.toContainText('Selecione uma conta', { timeout: 15000 });
      await page.locator('input[type="file"]').setInputFiles({
        name: `extrato-ciclo-${token}.csv`,
        mimeType: 'text/csv',
        buffer: Buffer.from(csv, 'utf-8'),
      });
      await expect(page.getByRole('heading', { name: 'Revisar transações' })).toBeVisible({ timeout: 30000 });
      await page.getByRole('button', { name: 'Continuar para Resumo' }).click();
      await page.getByRole('button', { name: /^Importar \d/ }).click();
      await page.waitForURL('**/expenses', { timeout: 15000 });

      // Sem ciclo na URL, abre no ciclo da transação mais recente importada
      // (abril do ano sorteado), e não no ciclo de hoje.
      await page.goto('/dashboard');
      await waitForPageLoad(page);
      await expect(numeros(page)).toContainText('R$ 132,00', { timeout: 15000 });

      // Dia 1: março tem 09/03 e 10/03.
      await page.getByRole('button', { name: 'Ciclo anterior' }).click();
      await expect(numeros(page)).toContainText('R$ 33,00', { timeout: 15000 });
      await listaDoCiclo(page, '2 gastos · R$ 33,00');

      // Dia 10: o ciclo de 10/03 vai até 09/04.
      await diaDoCiclo(page, sessao, 10);
      await page.goto(`/dashboard?ciclo=${ano}-03-10`);
      await waitForPageLoad(page);
      await expect(numeros(page)).toContainText('R$ 66,00', { timeout: 15000 });
      await listaDoCiclo(page, '2 gastos · R$ 66,00');

      await page.goto(`/dashboard?ciclo=${ano}-03-10`);
      await waitForPageLoad(page);
      await page.getByRole('button', { name: 'Próximo ciclo' }).click();
      await expect(numeros(page)).toContainText('R$ 88,00', { timeout: 15000 });
      await listaDoCiclo(page, '1 gasto · R$ 88,00');
    } finally {
      await diaDoCiclo(page, sessao, 1);
    }
  });
});
