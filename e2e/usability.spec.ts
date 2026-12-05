import { test, expect, type Page } from '@playwright/test';
import { TEST_USER, waitForPageLoad } from './fixtures/test-data';

/**
 * Usabilidade e acessibilidade básicas — achados da auditoria de UX de dez/2026.
 *
 * Cada teste trava uma regressão que já esteve em produção:
 * - valor em formato americano ("R$ 5000.00") no dashboard e nas listas;
 * - botões de exportação do relatório fora da tela no celular;
 * - relatório abrindo no mês civil em vez do ciclo de faturamento;
 * - botões só de ícone sem nome para leitor de tela;
 * - dois <h1> por página (o do cabeçalho mobile + o da página);
 * - erro de login em inglês ("Invalid login credentials").
 *
 * Roda nos dois projetos do CI (chromium e Mobile Chrome), então o teste de
 * layout do relatório só faz sentido no viewport estreito e se pula no largo.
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
    // Dicas de primeira visita e o card de instalar o PWA ficam por cima do
    // conteúdo; não são o objeto destes testes.
    await page.addInitScript(() => {
      localStorage.setItem('pwa-install-dismissed', new Date().toISOString());
      localStorage.setItem('tip-seen-reports-total-card', 'true');
      localStorage.setItem('tip-seen-dashboard-goal-card', 'true');
    });
  });

  test('dashboard mostra valores no formato brasileiro', async ({ page }) => {
    await page.goto('/dashboard');
    await waitForPageLoad(page);

    const meta = page.getByText(/Gasto atual/).locator('..');
    await expect(meta).toContainText('R$ 5.000,00', { timeout: 15000 });
    await expect(page.locator('main')).not.toContainText(VALOR_FORMATO_EN);
  });

  test('lista de despesas não exibe valor nem forma de pagamento crus', async ({ page }) => {
    await page.goto('/expenses');
    await waitForPageLoad(page);

    const main = page.locator('main');
    await expect(main).not.toContainText(VALOR_FORMATO_EN);
    await expect(main).not.toContainText(/credit_card|debit_card/);
  });

  test('relatório abre no ciclo de faturamento atual', async ({ page }) => {
    await page.goto('/reports');
    await waitForPageLoad(page);

    // Mesma regra de getCurrentBillingCycle(): antes do dia do ciclo, o ciclo
    // vigente começou no mês anterior.
    const hoje = new Date();
    const inicio = new Date(hoje.getFullYear(), hoje.getMonth(), TEST_USER.billingCycleDay);
    if (hoje.getDate() < TEST_USER.billingCycleDay) inicio.setMonth(inicio.getMonth() - 1);
    const esperado = [
      inicio.getFullYear(),
      String(inicio.getMonth() + 1).padStart(2, '0'),
      String(inicio.getDate()).padStart(2, '0'),
    ].join('-');

    await expect(page.getByLabel('Data Inicial', { exact: true })).toHaveValue(esperado);
  });

  test('botões de exportação cabem na tela do celular', async ({ page }, testInfo) => {
    test.skip(!testInfo.project.name.includes('Mobile'), 'layout estreito só no projeto mobile');

    await page.goto('/reports');
    await waitForPageLoad(page);

    const largura = page.viewportSize()!.width;
    for (const nome of ['CSV', 'XLSX', 'JSON', 'PDF']) {
      const botao = page.getByRole('button', { name: nome, exact: true });
      await expect(botao).toBeVisible();
      const caixa = (await botao.boundingBox())!;
      expect(caixa.x + caixa.width, `${nome} sai da tela`).toBeLessThanOrEqual(largura);
    }
  });

  for (const rota of ['/dashboard', '/expenses', '/accounts', '/chat', '/reports', '/notification-settings']) {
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
