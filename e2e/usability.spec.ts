import { test, expect, type Page } from '@playwright/test';
import { waitForPageLoad } from './fixtures/test-data';

/**
 * Usabilidade e acessibilidade básicas — achados da auditoria de UX de dez/2026.
 *
 * Cada teste trava uma regressão que já esteve em produção:
 * - valor em formato americano ("R$ 5000.00") no dashboard e nas listas;
 * - valor de cinco dígitos estourando os números do Raio-X a 360px;
 * - botões só de ícone sem nome para leitor de tela;
 * - dois <h1> por página (o do cabeçalho mobile + o da página);
 * - erro de login em inglês ("Invalid login credentials").
 *
 * Roda nos dois projetos do CI (chromium e Mobile Chrome); o teste do Raio-X
 * fixa o viewport em 360x780 nos dois.
 */

/** Valor monetário em formato americano: "R$ 1234.56" ou "R$ 0.00". */
const VALOR_FORMATO_EN = /R\$\s?\d+\.\d{2}(?!\d)/;

async function botoesSemNome(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const visivel = (el: Element) => {
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden';
    };
    return Array.from(document.querySelectorAll('button, [role="button"], [role="switch"]'))
      .filter(visivel)
      .filter((el) => {
        const temTexto = (el as HTMLElement).innerText?.trim();
        const rotulos = (el as HTMLButtonElement).labels;
        return !(
          temTexto ||
          el.getAttribute('aria-label') ||
          el.getAttribute('aria-labelledby') ||
          el.getAttribute('title') ||
          (rotulos && rotulos.length > 0)
        );
      })
      .map((el) => el.outerHTML.slice(0, 160));
  });
}

test.describe('Usabilidade e acessibilidade', () => {
  test.use({ storageState: 'artifacts/e2e/.auth/user.json' });

  test.beforeEach(async ({ page }) => {
    // O card de instalar o PWA fica por cima do conteúdo; não é o objeto
    // destes testes.
    await page.addInitScript(() => {
      localStorage.setItem('pwa-install-dismissed', new Date().toISOString());
    });
  });

  test('Raio-X mostra valores no formato brasileiro e cabe em 360px', async ({ page }) => {
    // Resumo fixo: o teste é de layout, não de cálculo (o cálculo tem teste
    // em src/lib/cycleSummary.test.ts). Valor de cinco dígitos é o caso que
    // estourava o cartão na revisão de UX (A2).
    await page.route('**/rest/v1/rpc/get_cycle_summary', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          start_date: '2026-11-05',
          end_date: '2026-12-05',
          total_spent: 12345.67,
          expense_count: 42,
          previous_total_spent: 11000,
          income: 15432.1,
          invested: 1000,
          left_over: 2086.43,
          installments_ahead: 12345.67,
          installments_next_3_cycles: 3000,
          average_income_3_cycles: 15000,
          income_cycles: 3,
          has_card_account: true,
          has_card_expenses: true,
          by_category: [
            { category_id: null, name: 'Alimentação com um nome de categoria bem comprido', color: '#f97316', icon: null, total: 12345.67, count: 42 },
          ],
        }),
      }),
    );
    await page.setViewportSize({ width: 360, height: 780 });
    await page.goto('/dashboard');
    await waitForPageLoad(page);

    const numeros = page.getByRole('region', { name: 'Números do ciclo' });
    await expect(numeros).toContainText('R$ 12.345,67', { timeout: 15000 });
    await expect(page.locator('main')).not.toContainText(VALOR_FORMATO_EN);

    const largura = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(largura, 'a página rola na horizontal').toBeLessThanOrEqual(360);
    for (const valor of await numeros.getByText(/^R\$/).all()) {
      const caixa = (await valor.boundingBox())!;
      expect(caixa.x + caixa.width, 'valor sai da tela').toBeLessThanOrEqual(360);
    }
  });

  test('lista de despesas não exibe valor nem forma de pagamento crus', async ({ page }) => {
    await page.goto('/expenses');
    await waitForPageLoad(page);

    const main = page.locator('main');
    await expect(main).not.toContainText(VALOR_FORMATO_EN);
    await expect(main).not.toContainText(/credit_card|debit_card/);
  });

  for (const rota of ['/dashboard', '/expenses', '/accounts', '/chat', '/settings']) {
    test(`${rota}: todo botão tem nome acessível e há um só h1`, async ({ page }) => {
      await page.goto(rota);
      await waitForPageLoad(page);
      await expect(page.locator('main h1').first()).toBeVisible({ timeout: 15000 });

      expect(await botoesSemNome(page)).toEqual([]);
      await expect(page.locator('h1')).toHaveCount(1);
    });
  }
});

test.describe('Login', () => {
  test('credencial errada mostra mensagem em português', async ({ page }) => {
    await page.goto('/auth');
    await waitForPageLoad(page);

    await page.getByPlaceholder('seu@email.com').first().fill(`ninguem-${Date.now()}@example.com`);
    await page.locator('input[type="password"]').first().fill('SenhaErrada1!');
    await page.getByRole('button', { name: /^entrar/i }).click();

    await expect(page.getByText('E-mail ou senha incorretos.')).toBeVisible({ timeout: 10000 });
  });
});
