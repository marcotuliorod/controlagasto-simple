import { test, expect, type Page } from '@playwright/test';
import { waitForPageLoad } from './fixtures/test-data';
import { buildNubankExtratoPdf } from './fixtures/nubankPdf';

/**
 * Importação de extrato — a ÚNICA porta de entrada de gasto do app.
 *
 * O lançamento manual saiu; se este fluxo quebrar, não há como registrar
 * despesa nenhuma. Até aqui a suíte não tinha nada cobrindo ele — o comentário
 * em `expense-crud.spec.ts` chegava a afirmar que a criação estava "coberta em
 * import-transactions", o que não era verdade.
 *
 * Escopo original: só CSV, que é o caminho **determinístico** — a edge
 * function `process-import-file` lê CSV e OFX por regra e só chama IA para
 * PDF de layout desconhecido. Desde 21/08/2026 os dois layouts Nubank
 * (extrato/fatura) também são lidos por regra, sem IA nenhuma — o que abriu
 * espaço para cobrir PDF sem exigir `AI_SERVICE_URL` no ar. O teste abaixo
 * cobre exatamente esse caminho.
 */

/** Cabeçalhos que o `autoDetectMapping` reconhece — sem eles o fluxo desviaria
 *  para o passo de mapeamento manual de colunas, que não é o que se testa aqui. */
const CABECALHO = 'Data;Historico;Valor';

/**
 * Token único desta execução, só com letras, usado como PREFIXO do histórico.
 *
 * Três restrições se somam, e cada uma já custou uma falha aqui:
 *
 * 1. chromium e Mobile Chrome dividem um usuário e um banco, então dado de
 *    nome fixo é reencontrado pela segunda passagem — o mesmo motivo que
 *    levou ao `uniqueLabel()` nas outras suítes.
 * 2. O `checkDuplicates()` da edge function casa comerciantes pelos 10
 *    PRIMEIROS caracteres, com data ±1 dia e valor igual. Com o token no fim
 *    ("SUPERMERCADO abc"), a segunda passagem casa em "supermerca" e as três
 *    linhas viram duplicatas: a aba Despesas chega em 0 e o teste quebra só no
 *    segundo projeto. Por isso o token vem na frente.
 * 3. `extractMerchant()` apaga sequências de 5+ dígitos — é assim que ele tira
 *    número de documento do histórico. Um token com dígitos poderia ser
 *    parcialmente comido, e o comerciante salvo deixaria de ser o procurado.
 *    Daí ser só de letras.
 */
function tokenUnico(): string {
  let token = '';
  while (token.length < 12) {
    token += Math.random().toString(36).replace(/[^a-z]/g, '');
  }
  return token.slice(0, 12).toUpperCase();
}

function hojeBR(): string {
  const hoje = new Date();
  const dia = String(hoje.getDate()).padStart(2, '0');
  const mes = String(hoje.getMonth() + 1).padStart(2, '0');
  return `${dia}/${mes}/${hoje.getFullYear()}`;
}

/** Sobe um CSV pela tela de importação e espera a prévia. */
async function enviarCsv(page: Page, nome: string, linhas: string[]) {
  await page.goto('/import-transactions');
  await waitForPageLoad(page);
  await expect(page.getByRole('combobox')).not.toContainText('Selecione uma conta', { timeout: 15000 });
  await page.locator('input[type="file"]').setInputFiles({
    name: nome,
    mimeType: 'text/csv',
    buffer: Buffer.from([CABECALHO, ...linhas].join('\n'), 'utf-8'),
  });
  await expect(page.getByRole('heading', { name: 'Revisar transações' })).toBeVisible({ timeout: 30000 });
}

/** Da prévia até a lista de gastos. */
async function confirmarImportacao(page: Page) {
  await page.getByRole('button', { name: 'Continuar para Resumo' }).click();
  await page.getByRole('button', { name: /^Importar \d/ }).click();
  await page.waitForURL('**/expenses', { timeout: 15000 });
  await waitForPageLoad(page);
}

test.describe('Importação de extrato', () => {
  test.use({ storageState: 'artifacts/e2e/.auth/user.json' });

  test('importa um CSV e a despesa aparece na lista', async ({ page }) => {
    const token = tokenUnico();
    const mercado = `${token} PADARIA AÇAÍ`;
    const padaria = `${token} PADARIA`;
    const salario = `${token} SALARIO`;
    const data = hojeBR();

    /*
     * Comerciante com acento de propósito: cobre o bug de encoding já
     * corrigido em `process-import-file/index.ts` (`atob()` sozinho tratava
     * o arquivo como Latin-1, e "ção" chegava como "Ã§Ã£o"). A asserção lá
     * embaixo, que já procurava `mercado` na lista de despesas, passa a
     * provar ponta-a-ponta que o texto acentuado chega correto.
     *
     * Débito vira gasto; o crédito do salário é classificado como renda e vai
     * para a aba Entradas (gravado em `money_movements`, não em `expenses`),
     * o que dá a contagem 2/1 conferida abaixo.
     */
    const csv = [
      CABECALHO,
      `${data};${mercado};-123,45`,
      `${data};${padaria};-45,90`,
      `${data};${salario};3500,00`,
    ].join('\n');

    await page.goto('/import-transactions');
    await waitForPageLoad(page);

    await expect(page.getByRole('heading', { name: 'Importar', exact: true })).toBeVisible();

    /*
     * A conta de destino é preenchida sozinha (a última usada ou "Pelo banco
     * do arquivo"), mas só depois que a consulta de contas resolve.
     */
    const contaDestino = page.getByRole('combobox');
    await expect(contaDestino).not.toContainText('Selecione uma conta', { timeout: 15000 });

    // O input é `hidden` — a zona de upload é uma div clicável. `setInputFiles`
    // não exige visibilidade para input de arquivo.
    await page.locator('input[type="file"]').setInputFiles({
      name: 'extrato-teste.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from(csv, 'utf-8'),
    });

    // Cold start da edge function entra nesta espera.
    await expect(page.getByRole('heading', { name: 'Revisar transações' })).toBeVisible({
      timeout: 30000,
    });

    // 2 gastos, 1 entrada (o crédito), 0 duplicados.
    await expect(page.getByRole('tab', { name: /Gastos/ })).toContainText('2');
    await expect(page.getByRole('tab', { name: /Entradas/ })).toContainText('1');
    await expect(page.getByRole('tab', { name: /Revisar/ })).toContainText('0');

    await page.getByRole('button', { name: 'Continuar para Resumo' }).click();

    await expect(page.getByRole('heading', { name: 'Resumo da Importação' })).toBeVisible();
    /*
     * 123,45 + 45,90 — o salário não entra. Valor com símbolo, via
     * `formatBRL()` ("R$ 169,35"); casar só o número cobre os dois.
     *
     * O mesmo valor aparece duas vezes na tela: no cartão dos gastos e na
     * quebra por categoria, já que as duas despesas caíram em "Sem categoria".
     * O cartão é o único que usa <p>, e é ele que interessa aqui.
     */
    await expect(page.getByRole('paragraph').filter({ hasText: '169,35' })).toBeVisible();

    await page.getByRole('button', { name: /Importar 2 gastos e 1 entrada/ }).click();

    // A página navega sozinha para a lista depois da celebração.
    await page.waitForURL('**/expenses', { timeout: 15000 });
    await waitForPageLoad(page);

    /*
     * A lista é virtualizada e o usuário acumula despesas das outras execuções,
     * então filtrar é o que garante que a linha procurada está renderizada.
     * O comerciante salvo passou pelo `extractMerchant()`, que aplica Title
     * Case — a busca do app compara em minúsculas, então o token basta.
     */
    await page.getByLabel('Buscar gastos').fill(token);

    await expect(page.getByText(new RegExp(mercado, 'i')).first()).toBeVisible({
      timeout: 15000,
    });
    // Formato pt-BR, igual ao resto do app (`formatBRL`). Antes esta tela usava
    // `toFixed(2)` e mostrava "R$ 123.45".
    await expect(page.getByText('R$ 123,45').first()).toBeVisible();
  });

  test('importa um PDF (extrato Nubank lido por regra, sem IA)', async ({ page }) => {
    /*
     * O PDF é gerado em memória (`buildNubankExtratoPdf`), não commitado como
     * binário: `process-import-file` calcula um hash do arquivo ANTES de
     * qualquer parsing e recusa reimportação ("Este arquivo já foi importado
     * anteriormente."), então um PDF estático faria este teste passar uma vez
     * e falhar em toda re-execução contra o mesmo usuário. `tokenUnico()` vira
     * uma linha extra no fim do texto extraído — muda o hash a cada rodada
     * sem criar uma transação fantasma (não bate o padrão de valor no fim da
     * linha, então o parser descarta como continuação).
     *
     * Conteúdo do PDF: o extrato Nubank anonimizado de
     * `_shared/fixtures/nubank-conta.txt`, o mesmo já coberto pelos testes
     * Deno de `statementLayouts.test.ts` — checksum contra os totais impressos
     * no próprio documento: 4 créditos somando R$ 1.259,00 e 9 débitos somando
     * R$ 4.280,06. Não confundir esse checksum (extração/parsing corretos)
     * com classificação de UI: dos 9 débitos, 8 são "Transferência
     * enviada pelo Pix". Seis vão para "Revisar" (`needsReview`, com
     * `selected: false` por padrão); os dois para casa de aposta (77POKER e
     * PAY4FUN) são gasto direto. Com o "Pagamento de boleto efetuado"
     * (R$ 199,00), são 3 gastos. Os 4 créditos vão para "Entradas": duas
     * rendas e dois prêmios de aposta (classification: refund).
     */
    const token = tokenUnico();
    const pdfBuffer = buildNubankExtratoPdf(token);

    await page.goto('/import-transactions');
    await waitForPageLoad(page);

    await expect(page.getByRole('heading', { name: 'Importar', exact: true })).toBeVisible();

    const contaDestino = page.getByRole('combobox');
    await expect(contaDestino).not.toContainText('Selecione uma conta', { timeout: 15000 });

    await page.locator('input[type="file"]').setInputFiles({
      name: 'extrato-nubank-teste.pdf',
      mimeType: 'application/pdf',
      buffer: pdfBuffer,
    });

    // PDF de layout reconhecido não passa por IA, mas ainda envolve extração
    // de texto local + parsing com máquina de estado — mesma folga de tempo
    // do caminho CSV (cold start da edge function).
    await expect(page.getByRole('heading', { name: 'Revisar transações' })).toBeVisible({
      timeout: 30000,
    });

    // Gastos: o boleto (199,00) e os dois Pix para casa de aposta (77POKER
    // 50,00 e PAY4FUN 35,00), que são gasto em "Apostas" e não transferência
    // (parecer financeiro, E7). Entradas: duas rendas e os dois prêmios do
    // 77POKER, que entram como estorno e abatem o gasto.
    await expect(page.getByRole('tab', { name: /Gastos/ })).toContainText('3');
    await expect(page.getByRole('tab', { name: /Entradas/ })).toContainText('4');
    // Revisar conta o que espera decisão: as 6 transferências, sem duplicata.
    await expect(page.getByRole('tab', { name: /Revisar/ })).toContainText('6');

    await page.getByRole('button', { name: 'Continuar para Resumo' }).click();

    await expect(page.getByRole('heading', { name: 'Resumo da Importação' })).toBeVisible();
    // Só os gastos entram no total (199,00 + 50,00 + 35,00) — as 6
    // transferências ficam de fora por padrão (`selected: false`), o usuário
    // decidiria em "Revisar".
    await expect(page.getByRole('paragraph').filter({ hasText: '284,00' })).toBeVisible();
  });

  test('recusa arquivo de formato não suportado', async ({ page }) => {
    await page.goto('/import-transactions');
    await waitForPageLoad(page);

    await page.locator('input[type="file"]').setInputFiles({
      name: 'extrato.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('isto nao e um extrato'),
    });

    /*
     * Validação é no cliente: nada sobe, nenhuma edge function é chamada.
     * Filtrar pelo texto mantém a asserção acessível (o erro precisa ser
     * anunciado) sem depender de não haver outro alerta na tela.
     */
    await expect(
      page.getByRole('alert').filter({ hasText: /formato não suportado/i }),
    ).toBeVisible();
  });

  /*
   * Issue #97 (critérios da versão enxuta): extrato e fatura do mesmo mês não
   * contam o cartão duas vezes, e a fatura cria a conta de cartão do banco.
   */
  test('extrato e fatura do mesmo mês não duplicam o cartão', async ({ page }) => {
    const token = tokenUnico();
    const data = hojeBR();

    // Extrato da conta: o pagamento da fatura fica de fora, a padaria entra.
    await enviarCsv(page, 'extrato-conta.csv', [
      `${data};${token} PAGAMENTO DE FATURA;-300,00`,
      `${data};${token} PADARIA CONTA;-20,00`,
    ]);
    await expect(page.getByRole('tab', { name: /Gastos/ })).toContainText('1');
    // O pagamento de fatura não espera decisão: Revisar fica em zero e ele
    // aparece só na seção "Não entram na conta".
    await expect(page.getByRole('tab', { name: /Revisar/ })).toContainText('0');
    await page.getByRole('tab', { name: /Revisar/ }).click();
    await expect(page.getByText(/PAGAMENTO DE FATURA/i).first()).toBeVisible();
    await confirmarImportacao(page);

    // Fatura do cartão do mesmo mês: os itens entram um a um.
    await enviarCsv(page, 'fatura-nubank.csv', [
      `${data};${token} RESTAURANTE NUBANK;-180,00`,
      `${data};${token} FARMACIA CARTAO;-120,00`,
    ]);
    await expect(page.getByRole('tab', { name: /Gastos/ })).toContainText('2');
    await confirmarImportacao(page);

    await page.getByLabel('Buscar gastos').fill(token);
    const lista = page.getByRole('list', { name: 'Lista de gastos' });
    await expect(lista.getByRole('listitem')).toHaveCount(3, { timeout: 15000 });
    await expect(lista).not.toContainText(/pagamento/i);

    // A fatura criou (ou reusou) a conta de cartão com o nome do banco.
    await page.goto('/accounts');
    await waitForPageLoad(page);
    await expect(page.getByText('Nubank (cartão)').first()).toBeVisible({ timeout: 15000 });
  });

  test('categoria corrigida na revisão vale na importação seguinte', async ({ page }) => {
    const token = tokenUnico();
    const data = hojeBR();
    const loja = `${token} LOJA QUALQUER`;

    await enviarCsv(page, 'extrato-categoria-1.csv', [`${data};${loja};-33,10`]);
    await page.getByRole('row', { name: new RegExp(token, 'i') }).getByRole('combobox').click();
    await page.getByRole('option', { name: /Lazer/ }).click();
    await confirmarImportacao(page);

    // Editar o gasto abre com a categoria gravada, não com "Escolher": o
    // Select do Radix recebia o value antes de as categorias carregarem.
    await page.goto('/expenses');
    await waitForPageLoad(page);
    await page.getByLabel('Buscar gastos').fill(token);
    await page.getByRole('link', { name: new RegExp(`^Editar gasto .*${token}`, 'i') }).first().click();
    await expect(page.locator('#category')).toContainText('Lazer', { timeout: 15000 });

    // Outro arquivo, outro valor (não é duplicata), mesmo estabelecimento.
    await enviarCsv(page, 'extrato-categoria-2.csv', [`${data};${loja};-47,80`]);
    await expect(
      page.getByRole('row', { name: new RegExp(token, 'i') }).getByRole('combobox'),
    ).toContainText('Lazer');
  });

  /*
   * Revisão da UX no PR 104: a prévia quebrava em 360 pt (abas com contador,
   * "Revisar transferências" e "Cancelar" fora da tela). Com uma transferência
   * e uma duplicata, nada sai da largura e o rodapé conta os dois.
   */
  test('prévia cabe em 360 pt com transferência e duplicata', async ({ page }) => {
    const token = tokenUnico();
    const data = hojeBR();
    const mercado = `${data};${token} MERCADO TELA;-12,30`;

    await enviarCsv(page, 'extrato-tela-1.csv', [mercado]);
    await confirmarImportacao(page);

    await page.setViewportSize({ width: 360, height: 780 });
    await enviarCsv(page, 'extrato-tela-2.csv', [mercado, `${data};PIX ENVIADO ${token} FULANO;-40,00`]);

    // Com pendência, abre em Revisar.
    await expect(page.getByRole('tab', { name: /Revisar/ })).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByRole('tab', { name: /Revisar/ })).toContainText('2');
    await expect(page.getByText('2 itens ficam de fora até você decidir.')).toBeVisible();

    const controles = page.locator('[role="tab"], button:visible');
    const caixas = await controles.evaluateAll((els) =>
      els.map((el) => {
        const r = el.getBoundingClientRect();
        return { texto: (el.textContent ?? '').trim().slice(0, 30), esquerda: r.left, direita: r.right };
      }),
    );
    const fora = caixas.filter((c) => c.esquerda < 0 || c.direita > 360);
    expect(fora).toEqual([]);
  });
});
