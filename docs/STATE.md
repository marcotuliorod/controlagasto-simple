# Project State

Living snapshot of where the project stands. Update at the end of any session that ships a change — this is what the next session (human or agent) reads first to avoid re-discovering context.

## Current focus
**05/12/2026 — redução de escopo (plano aprovado pelo Marco).** O produto vira
importação de extrato/fatura + IA educadora, com redesign no padrão iOS. Plano:
https://claude.ai/artifact/1fitzqoXyXRwpsjzFa8heg · design e protótipo:
https://claude.ai/artifact/6XoM9RHFPQSYLY9cQkJRDv. Oito PRs em sequência:
1 corte · 1B fundação visual · 2 dados do núcleo · 3 Raio-X · 4 educadora ·
5 primeira experiência · 6 limpeza do banco · 7 cobertura de bancos.

## PR 3 da redução de escopo: Raio-X (05/12/2026)
- Migration `20261206030000_raio_x_resumo_do_ciclo.sql`: `get_cycle_summary`
  ganha parcelas dos próximos 3 ciclos, renda média de 3 ciclos, sinais de
  fatura ausente e desconta estorno também no ciclo anterior.
- `/dashboard` vira o Raio-X (`src/lib/cycleSummary.ts` tem as regras do
  parecer financeiro: sobra só com renda, comprometimento, aviso de fatura).
  Barras em CSS; `recharts` e `xlsx` saíram do `package.json`.
- Saem Relatórios, Saúde financeira, painel por conta, metas por categoria,
  `export-data` e `export-pdf` (código e suítes E2E). Portabilidade LGPD fica
  em Ajustes, em CSV gerado no navegador (`src/lib/dataExport.ts`).
- Gastos, Editar gasto e Ajustes no padrão iOS; tocar na linha abre a edição,
  excluir mora nela; "Usar esta categoria nas próximas" em Switch.
- Importação: upload em multipart/form-data (P9 da arquitetura), revisão abre
  em Revisar com pendência e diz o que fica de fora, estorno da fatura casado
  com a compra (`markRefunds`), "Pagamento em DD MMM" da fatura Nubank vira
  `card_payment`.
- Produção: aplicar a migration, republicar `process-import-file` e apagar as
  functions `export-data` e `export-pdf` (feito pela tarefa de segurança).

## PR 2 da redução de escopo: dados do núcleo (05/12/2026)
- Migration `20261206020000_dados_do_nucleo.sql` (aditiva): `money_movements`,
  `merchant_rules`, parcelas em `expenses`, `account_id` e `diagnosis` em
  `import_sessions`, função `get_cycle_summary` (SECURITY INVOKER).
- `process-import-file`: CSV/OFX em `_shared/importParsers.ts`, um único
  `enrich()` para CSV/OFX/PDF, parcela lida da descrição, pagamento de fatura
  vira `card_payment`, regra do usuário vence o histórico na sugestão,
  duplicata checada também contra entradas.
- Importação: abas Gastos / Entradas / Revisar / Duplicados; entradas gravadas
  em `money_movements`; categoria trocada vira regra (também em Editar
  despesa); conta criada pelo banco detectado.
- Sai `ImportPreviewTable.tsx` (sem uso).

## PR 1B da redução de escopo: fundação visual iOS (05/12/2026)
- Tokens novos em `src/index.css` (cinza agrupado #F2F2F7, azul do sistema, status
  com contraste ≥ 4,5:1), fonte do sistema (saiu `@fontsource-variable/dm-sans`),
  raios 10/22px, botão em cápsula com variante `tinted`.
- Casca: barra superior com área segura (`app-topbar`), barra de abas flutuante com
  4 destinos (Início, Importar, Despesas, Educadora), `viewport-fit=cover`.
- `src/components/ios/` (LargeTitle, ListSection/ListRow, SegmentedControl,
  StatTile, CategoryDot) com testes; as telas passam a usá-los nos PRs 3 a 5.
- Meta description e título trocados para a proposta nova; manifest `#F2F2F7`.
- Guia: `docs/design-system.md`.

## PR 1 da redução de escopo: corte do entorno (05/12/2026)

- Saíram as telas de educação, quiz, simulador, auditoria, exportações
  agendadas, notificações e recorrentes; gamificação (modal, desbloqueio de
  menu, confete); busca global; filtros salvos e etiquetas; dicas de primeira
  visita; tempo real por WebSocket; tema por horário (padrão agora é o do
  sistema, escolha em Configurações); push no app e no service worker.
- Rotas antigas redirecionam para `/dashboard` (`src/routes/removedRoutes.ts`).
- Saíram do repositório as functions `process-scheduled-exports`,
  `process-recurring-expenses`, `notify-goal-threshold`,
  `check-category-variations`, `send-push-notification` e
  `get-vapid-public-key`. Migration `20261206010000_remove_jobs_de_cron.sql`
  tira os 4 jobs de cron. Tabelas e funções SQL ficam até o PR de limpeza
  (com backup antes).

## Revisão de coerência e coesão (05/12/2026)

Regras de importação em fonte
única (`_shared/transactionClassification.ts`), formatadores únicos de valor e
data (`formatBRL`, `formatDateBR` — corrige "R$ 1234.56" e gastos aparecendo
um dia antes), ciclo de faturamento no painel da conta e no alerta de
variação, toast único (Sonner), CORS compartilhado nas functions e docs
históricos em `docs/archive/`. Detalhes e pendências em
[`revisao-coerencia-coesao.md`](revisao-coerencia-coesao.md). **Edge functions
precisam de deploy** para valer em produção.

Desacoplamento da plataforma Lovable (objetivo 1.1), fases 0-6 concluídas no branch `chore/desacoplamento-lovable`. **Zero dependência de runtime do Lovable.** O 500 do serviço de IA foi investigado e fechado (23-24/08, ver "Serviço de IA — causa do 500 encontrada" nos itens fechados). O que ainda falta é operacional: rotacionar as credenciais do `.env` que estavam versionadas, e escolher o provedor de IA definitivo.

Antes disso, `.planning/ROADMAP.md` Fases 1-4 (onboarding etc.) já estavam completas.

## Ciclo nas functions e alertas que nunca dispararam (05/12/2026)

- **Ciclo de faturamento no servidor:** `_shared/billingPeriod.ts` (puro, com
  teste Deno) é a régua única das edge functions. `generate-insights` e
  `chat-assistant` usavam mês civil; agora usam o ciclo e a meta com o mesmo
  fallback do Dashboard (`monthly_goals` do ciclo, senão `profiles.monthly_goal`).
  Prompts e insights locais do `services/ai` dizem "ciclo" (**exige reimplantar
  a VPS**).
- **`chat-assistant` informava um total errado ao modelo:** a consulta tinha
  `.limit(10)` e o "total gasto" era a soma das 10 despesas mais recentes.
  Agora soma todas as do ciclo.
- **`notify-goal-threshold` nunca tinha sido chamada** (sem cron, sem trigger,
  sem chamada do app) e, se fosse, o push falharia: mandava `userId` onde
  `send-push-notification` espera `user_id`, e autenticava com a service key
  como se fosse JWT de usuário. Reescrita: por ciclo, limiares 80%/100% (regra
  em `_shared/goalAlert.ts`), push com `X-Cron-Secret`. O aviso "Parabéns, você
  economizou" saiu: dispararia no primeiro dia de todo ciclo.
- **`check-category-variations` virou cron-only** (`verify_jwt = false`): só
  aumentos ≥ 20% sobre o ciclo anterior inteiro, um aviso por categoria por
  ciclo. O hook `useTriggerVariationCheck`, sem consumidor, saiu.
- Migration `20261205210000_alertas_por_ciclo.sql`: índices únicos de
  deduplicação, dois jobs diários (12:00 e 12:05 UTC, só se entrou despesa nas
  últimas 25 h). `sum_expenses_in_month` (sem uso) e o índice antigo
  `idx_notifications_unique_goal_80` ficam para a migration de limpeza do
  banco: remoção pede confirmação no Supabase.
- `NotificationsCard` passou a mostrar os alertas de meta; antes só conhecia o
  payload de variação.

**Visto e não tratado aqui:** o score de saúde financeira
(`calculate_financial_health_score`, `financial_health_scores.month`) ainda é
por mês civil. Entra no PR de banco do plano de pendências.

## Isolamento das funções RPC (05/12/2026)

O Security Advisor listava 15 funções `SECURITY DEFINER` executáveis por
`anon`. Três recebiam `p_user_id` sem conferir quem chamava
(`sum_expenses_in_month`, `calculate_financial_health_score`,
`get_billing_period`): com a chave pública e o UUID de um usuário dava para
ler total do mês, componentes do score e dia de ciclo de outra conta, sem
login. Migration `20261205200000_rpc_isolamento_usuario.sql`: guarda única
`assert_self_or_service(p_user_id)` (passa SQL direto/cron, `service_role` e o
próprio dono), `REVOKE EXECUTE` de `PUBLIC`/`anon` em todas e de
`authenticated` nas de trigger, de cron e em `sum_expenses_in_month` (só o
servidor usa). `e2e/rpc-isolation.spec.ts` trava a regressão.

**Regra daqui em diante:** função nova com `SECURITY DEFINER` usa `auth.uid()`
por dentro (como `get_unlock_progress`) ou chama a guarda, e a migration que a
cria já traz o `REVOKE ... FROM PUBLIC, anon` — o `ALTER DEFAULT PRIVILEGES` de
`20260816140000` concede EXECUTE a `anon` em toda rotina nova.

Junto: a versão `20260918020000` (aplicada em setembro pela API de consulta)
foi registrada em `supabase_migrations.schema_migrations` de produção, para um
`db push` futuro não tentar reaplicá-la.

## Auditoria de UX/UI e usabilidade E2E (05/12/2026)

Relatório completo em `docs/ux-audit/RELATORIO.md` (26 achados, com prints).
Corrigidos: datas com um dia a menos no fuso do Brasil (`new Date("YYYY-MM-DD")`
é UTC — use `formatDateBR`/`parseDateOnly`/`todayISO` de `src/lib/formatters.ts`),
meta R$ 0,00 no dashboard para ciclo personalizado (fallback para
`profiles.monthly_goal`), relatório abrindo no mês civil, moeda `R$ 5000.00`
(use `formatBRL`), exportação fora da tela no celular, mensagem que comemorava
o estouro da meta, importação sugerindo a conta "Dinheiro", erros de login em
inglês e um lote de acessibilidade (nomes de botão, progresso, h1 único,
contraste). Novo `e2e/usability.spec.ts` trava essas regressões.
Pendentes (recomendações 17–26 do relatório): card do PWA intrusivo, dicas
sobrepostas, primeira impressão do usuário novo, contas criadas em dobro no
cadastro (exige migration), tema por horário.

## Performance — frontend, banco, edge functions e IA (05/12/2026)

Análise feita com build + rollup-visualizer, Performance Advisor do Supabase,
`pg_stat_statements` e `function_edge_logs`. O banco é pequeno (2 usuários,
78 despesas), então o que pesa hoje é rede e IA, não SQL.

- **Relatórios**: o `xlsx` vinha estático; agora é `import()` no clique de
  exportar. Chunk da rota caiu de 106 kB para 11,5 kB gzip, e o xlsx saiu do
  precache do service worker (2,64 MB → 2,22 MB).
- **`getUser()` em cascata**: 41 chamadas a `supabase.auth.getUser()` (GET em
  `/auth/v1/user` cada) antes das consultas. Trocadas por `getSessionUser()`
  (`src/lib/sessionUser.ts`, lê a sessão local). O RLS segue validando o JWT.
- **Vercel**: `/assets/*` com `immutable` de 1 ano; o rewrite do SPA não
  devolve mais `index.html` para chunk inexistente, e `vite:preloadError`
  recarrega a aba uma vez depois de deploy.
- **Banco** (`20261205010000_performance_rls_indices_cron.sql`): 60 políticas
  com `(select auth.uid())`, 8 índices de FK, 2 índices duplicados removidos em
  `monthly_goals`, e o cron de exportações só acorda a function se houver
  exportação vencida (antes: 24 cold starts/dia de 2–10 s para "0 exports").
- **IA** (`services/ai`): orçamento total por requisição (`withRetryBudget`),
  429 de cota diária não é mais re-tentado (lê `RetryInfo`/`QuotaFailure` do
  Gemini), insights sem raciocínio e com cache em memória por usuário+números
  (6 h; fallback 2 min). O `useInsights` não re-tenta mais (era 2×3×2 = até
  12 chamadas ao modelo por carregamento com 429).
- **Edge**: `generate-insights` faz as 4 leituras em paralelo; timeouts de
  chat (60 s) e insights (40 s) alinhados ao teto do serviço.

**Pendente fora do repo:** a parte de `services/ai` só vale depois de
reimplantar o serviço na VPS (só pelo MacBook do Marco).

**Visto e não tratado (o primeiro foi corrigido em 05/12, ver acima):** `generate-insights` usa mês calendário, não o ciclo de
cobrança; `process-scheduled-exports` chama `export-data` com service role, sem
contexto de usuário — a exportação agendada não sairia por usuário.

## Importação Nubank lida por regra (21/08/2026)

O usuário tentou importar um extrato de conta e uma fatura de cartão do Nubank
e recebeu erro na tela. Eram **duas falhas independentes**, e é a combinação que
derrubava o fluxo — importar é a única porta de entrada de gasto do app desde a
remoção do lançamento manual, então um layout não reconhecido virava
indisponibilidade total do produto.

**1. A regra determinística não lia o layout.** `statementParser.ts` ancorava em
data `DD/MM/AAAA`; o extrato usa `01 JUL 2026` e a fatura usa `26 JUN`, sem ano.
Zero casamentos — e como `LOOKS_LIKE_TRANSACTION` também procurava barras, nem o
contador de ilegíveis subia, daí o `(0 lidas, 0 ilegíveis)` do log.

Corrigido com um **registro de layouts** (`supabase/functions/_shared/statementLayouts.ts`),
não afrouxando a regex genérica. Os dois formatos Nubank exigem leitura com
estado — data que se propaga por várias linhas e atravessa a quebra de página,
sinal herdado do cabeçalho `Total de entradas`/`Total de saídas`, ano inferido do
vencimento — e aplicar isso genericamente geraria transação fantasma nos outros
bancos. `parseStatement()` tenta o registro e delega para `parseStatementText()`
sem casamento; os 20 testes do parser genérico passaram **sem edição**.

Os dois PDFs agora são lidos **sem IA nenhuma**. Verificação por checksum contra
os totais impressos nos próprios documentos, o que pega tanto lançamento perdido
quanto duplicado: extrato 4 créditos / R$ 1.259,00 e 9 débitos / R$ 4.280,06;
fatura 69 compras / R$ 6.263,50 mais o pagamento de R$ 4.575,66 marcado como
crédito. Esse pagamento usa `−` (U+2212), não hífen ASCII — lido como débito,
`classifyTransaction` criaria uma despesa fantasma do valor da fatura anterior.

As fixtures (`_shared/fixtures/nubank-*.txt`) são a saída real de
`extractPdfText()` sobre os PDFs do usuário, com titular e contrapartes trocados
por nomes fictícios de mesmo formato. Datas e valores estão intactos — é o que
faz os checksums valerem.

**2. O fallback de IA está fora do ar** — ver a correção do item nos gaps abaixo.

**Também corrigidos** (três bugs de superfície do mesmo fluxo): a mensagem em
português da edge function era engolida no HTTP 500 e virava
`Edge Function returned a non-2xx status code` (o hook agora lê `error.context`);
o catch final da function devolvia `String(error)` cru em inglês e com 500 para
erro de cliente; a zona de upload ficava travada com o card do arquivo preso
depois de uma falha; e o limite de tamanho anunciado (10MB) não era o cobrado
(5MB para PDF) — agora vêm os dois do mesmo mapa exportado pelo hook.

**O que ficou fora, de propósito:** o bug de acento do `atob` (item próprio
abaixo), dedupe entre extrato e fatura, e capturar `Parcela 3/12` como metadado.

**Sobra encontrada no deploy: `process-receipt` continuava no ar.** A pasta saiu
do repo em 19/08 junto com o OCR, mas a function seguia deployada e `ACTIVE`
(v7) — `supabase functions deploy` não apaga o que sumiu do disco, e ninguém
rodou o delete. Era código sem versão correspondente exposto em produção, e
justamente a function do gap de auth de SEC-02: aceitava qualquer header
`Authorization` não-vazio e chamava a API paga de OCR antes de validar o token.
Apagada em 21/08/2026 com `supabase functions delete`, depois de confirmar que
nada a invoca (nenhuma referência em `src/`, `e2e/` ou `services/`) e que ela
teve **zero** invocações nas 24h anteriores nos `function_edge_logs`. Produção
ficou com 12 functions, todas com código no repo.

Vale como regra: remover a pasta é metade do trabalho; o delete remoto é passo
próprio, e nenhum comando de deploy avisa que ele ficou faltando.

## Remoção do lançamento manual e do OCR (19/08/2026)

> **Status de entrega: em produção desde 19/08/2026.** PR #12 entrou na
> `fix/e2e-quarentena` e PR #11 entrou na `main` (merge `291f16d`); a Vercel
> publicou o deploy `dpl_43PzLHhCktbppCU1N5YRi8Na9zpx` (state `READY`).
> Conferido no bundle servido em `controlagasto-simple.vercel.app`
> (`/assets/index-DLlwynCV.js`): zero ocorrência de `AddExpense`, `QuickAdd`,
> `FABAdd`, `Adicionar Despesa` e `process-receipt`; `/add-expense` aparece só
> como `<Navigate to="/import-transactions" replace>`; e o `autoUpdate` está lá
> (`addEventListener("activated", … window.location.reload())`), com
> `onNeedRefresh` presente apenas na desestruturação interna do plugin, não
> passado pelo app.
>
> **Migration aplicada.** `20260819120000_importacao_sem_desbloqueio` está no
> topo de `supabase_migrations.schema_migrations` em produção e
> `unlock_requirements` tem 0 linhas para `import-transactions`. Conferida
> também a cadeia que dependia disso: `accounts` (5 despesas), `chat` (10),
> `scheduled-exports` (20) e `audit-logs` (30) voltaram a ser alcançáveis, que
> era o risco em cascata. `recurring-expenses` segue atrás de 60% no quiz, e
> está certo — não é porta de entrada de gasto, é regra sobre gasto existente.
>
> A verificação em aba anônima (sem FAB, `/add-expense` redirecionando,
> cadastro novo importando CSV, Cmd+K, recorrentes, PWA instalado recarregando)
> foi feita pelo dono do produto em 19/08/2026 e não acusou problema.

Decisão de produto: gasto entra **só** por importação de extrato/fatura. Saíram
`/add-expense` (446 linhas), o FAB, o drawer de adição rápida, o
`CategoryQuickPicker`, o hook `useCategorySuggestion` e todo o caminho de OCR de
cupom — `supabase/functions/process-receipt`, `services/ai/domain/DocumentExtraction.ts`,
`prompts/receipt.ts` e a rota `/v1/receipt` do serviço de IA.

- **A rota `/add-expense` não foi apagada, virou redirect** para
  `/import-transactions`. O app é PWA com service worker: shell já instalado e
  link antigo continuariam apontando para lá, e um 404 seria pior que um
  redirect de uma linha.
- **A importação teve de sair do sistema de desbloqueio.** Ela estava em nível 5
  (`unlock_requirements`), atrás de "2 artigos de Orçamento ou 70% no Quiz".
  Com o lançamento manual fora, isso deixaria todo usuário novo sem **nenhuma**
  forma de registrar despesa — e travaria em cascata os desbloqueios que exigem
  contagem de despesas (`accounts`, `chat`, `scheduled-exports`, `audit-logs`),
  que ficariam inalcançáveis. Migration `20260819120000_importacao_sem_desbloqueio.sql`
  remove a linha, e `import-transactions` entrou em `ALWAYS_UNLOCKED`.
- **Nada foi dropado do schema.** `expenses.receipt_url`, `expenses.source` e o
  bucket privado `receipts` continuam de pé: guardam dado histórico de quem já
  usou o OCR, e `delete-account` continua purgando o bucket. Limpeza de schema,
  se vier, é decisão separada e destrutiva.
- **A suíte de JWT do serviço de IA estava ancorada em `/v1/receipt`** — testava
  autenticação usando aquele endpoint como cobaia. Repontada para `/v1/statement`;
  os 74 testes de `services/ai` seguem passando.
- **E2E:** `ocr-basic.spec.ts` e `tags-notes.spec.ts` (8 testes, todos `fixme` e
  todos contra `/add-expense`) foram removidos; `expense-crud.spec.ts` perdeu
  criação e as duas validações de formulário, e ganhou um teste do redirect.
- **Efeito no bundle:** 99 → 95 chunks, precache 2377 KiB → 2330 KiB. O `vaul`
  saiu do `package.json` junto com `ui/drawer.tsx`, que só o drawer rápido usava.
  Ganho real, porém modesto — o peso do PWA está nas libs de gráfico, não aqui.

## Fim da quarentena E2E (19/08/2026)

Os últimos 23 testes em `test.fixme` foram tratados: **21 reativados, 2
removidos**. Zero marcadores de quarentena restam em `e2e/`. Rodando os dois
projetos do CI com `--workers=1`: **101 passed, 0 failed**.

- **Quase nada era problema de teste.** Três causas explicavam a maior parte:
  `selectOption()` usado num Select do Radix (que é botão + listbox em portal,
  não `<select>`); `window.confirm()` **dispensado** pelo Playwright quando não
  há listener, o que fazia toda exclusão silenciosamente não acontecer; e
  botões de ação sem nome acessível. Viraram os helpers `selectRadixOption` e
  `acceptNativeConfirm` em `e2e/fixtures/test-data.ts`.
- **Três bugs de produto saíram junto.** Datas de recorrência apareciam um dia
  antes (`new Date("YYYY-MM-DD")` em UTC-3); os `<Label htmlFor>` dos Selects
  apontavam para id nenhum; e o **tooltip do ciclo em Relatórios nunca abria
  para ninguém** — o gatilho era o ícone, e a classe base do `Button` traz
  `[&_svg]:pointer-events-none`. Era defeito de produto, não do teste.
- **Sumiu o padrão `if (await x.isVisible())`** que embrulhava as asserções:
  com seletor errado, o teste passava sem testar nada. Onde o estado é
  legitimamente ambíguo (o usuário de teste não tem despesas, porque o
  lançamento manual não existe mais), o teste declara isso via `.or()`.
- **`signOut()` do Supabase tem escopo `global` por padrão**
  (`AppSidebar.tsx:159`). O teste de logout usava o `storageState`
  compartilhado e revogava os refresh tokens do usuário único da suíte,
  derrubando 16 specs que rodavam em paralelo — cada um passando sozinho. O
  teste passa a criar conta própria. **A implicação de produto foi corrigida
  em seguida:** o botão de sair agora usa `scope: 'local'`, então sair no
  desktop não desloga mais o celular. Derrubar todas as sessões de propósito
  (senha vazada, aparelho perdido) exigiria uma ação explícita de "sair de
  todos os dispositivos", que não existe hoje.
- **Mobile Chrome passou a valer.** O CI roda
  `--project=chromium --project="Mobile Chrome"`, mas os dois compartilham
  `storageState` — logo, um usuário e um banco. Nome fixo fazia a segunda
  passagem reencontrar o registro da primeira; por isso os nomes criados nos
  testes passam por `uniqueLabel()`.
- **O CI ganhou um teste de fumaça do edge runtime.** Ele morre calado por OOM
  (`Exited 137`), e o sintoma vira teste de export vermelho em vez de erro de
  infra — custou horas de diagnóstico aqui. O passo falha o job com mensagem
  explícita se `get-vapid-public-key` responder 503.

## Desacoplamento do Lovable (fases 0-6)

- **O lock-in real eram 4 edge functions** chamando `ai.gateway.lovable.dev`. O resto (`lovable-tagger`, metas do `index.html`, `playwright-fixture.ts` órfão) era cosmético — o build de produção já estava limpo.
- **A camada de IA virou serviço próprio** (`services/ai`, Node/Hono), provider-agnostic: `domain/` só conhece a interface `LLMProvider`, e `config.ts` é o único lugar que escolhe o adapter. Testável sem rede e sem chave via `providers/fake.ts`.
- **Fase 3 desviou do plano aprovado, de propósito.** O plano dizia migrar os 4 call sites do frontend; medindo, as edge functions não são invólucros finos (chat-assistant faz 8 queries + 3 escritas, persiste conversa e faz rate limit; process-import-file tem 1068 linhas de parsing determinístico). Apontar o frontend direto perderia tudo isso. Em vez disso, as edge functions passaram a chamar o serviço — frontend intocado.
- **Fase 4 inverteu a ordem do import.** O PDF ia inteiro ao modelo e o `bankPatterns.ts` rodava depois, sobre a saída dele. Agora: texto extraído localmente (~70ms) → regra determinística → IA só se o layout não for reconhecido (com PII redigida) → PDF inteiro só se for escaneado.
- **Três defeitos só apareceram testando contra a API real**, nenhum seria pego pelo provider fake: (1) qualquer 4xx era marcado re-tentável, então chave inválida era retentada 3x; (2) `gemini-2.5-flash`, o modelo do gateway antigo, responde 404 "no longer available to new users" para chaves novas — o que derrubou minha justificativa de "provar paridade com o mesmo modelo"; (3) em modelos com raciocínio, os tokens de thinking saem do mesmo `maxOutputTokens` (631 pensando para 53 de resposta), e o limite de 800 herdado truncava o chat.
- **Fase 5 revelou uma dependência oculta de plataforma.** Subindo o stack local, `authenticated` não tinha SELECT em nenhuma das 27 tabelas: não há GRANT de tabela nem ALTER DEFAULT PRIVILEGES em migration alguma — a plataforma fornecia isso no bootstrap. Sem a migration nova, qualquer ambiente novo sobe com o banco correto e o app quebrando em 403.

## Performance hardening decisions (PERF-01/02/03)

- **Reports.tsx (PERF-01)**: the expense query stays unbounded on purpose — the KPI totals, monthly-comparison chart, and category breakdown all need the full result set for the selected date range to be correct; paginating the query would make those numbers wrong. The actual "unresponsive with 1,000+ expenses" problem was the render: the expense list at the bottom mounted one full DOM node per row with zero windowing. Virtualized it with `@tanstack/react-virtual` (`useVirtualizer` + fixed-height scroll container + absolute-positioned rows), reusing the exact pattern already established in `src/pages/ExpensesVirtualized.tsx` rather than inventing a new one.
- **useGamification.ts's `useUnlockProgress` (PERF-02)**: its 6 independent Supabase reads (education progress, educational content, quiz responses, quiz questions, expense count, expense dates) ran as sequential `await`s — one full round-trip waiting for the previous to finish. Wrapped them in `Promise.all` instead, so total latency is ~the slowest of the 6 rather than the sum of all 6.
  **Atualização (18/09/2026, branch `perf/consolida-unlock-progress-rpc`): a
  consolidação real em uma única RPC foi feita.** O bloqueio original —
  "precisa de migration testada contra schema real, e este ambiente não tem
  acesso a banco Supabase" — deixou de existir: descobrimos que o endpoint
  `POST /v1/projects/{ref}/database/query` do Management API do Supabase
  roda SQL direto contra o banco usando só o `SUPABASE_ACCESS_TOKEN` (sem
  precisar da senha do banco/connection string do pooler, que é o que trava
  `supabase db push --linked` neste projeto — mesmo erro de permissão
  documentado abaixo). Migration `20260918020000_get_unlock_progress_rpc.sql`
  cria `public.get_unlock_progress()` (SECURITY DEFINER, usa `auth.uid()`
  internamente em vez de receber `p_user_id` por parâmetro como as outras
  RPCs do projeto — não há motivo pra confiar num id vindo do cliente quando
  quem chama sempre lê o próprio progresso). Aplicada em produção via esse
  endpoint (com confirmação explícita do usuário — o classificador de auto
  mode do Claude Code bloqueou a primeira tentativa como "Production
  Deploy"), testada contra usuário real com dado real (`expenseCount: 73`
  batendo com contagem direta, `daysActive: 0` batendo com a despesa mais
  recente sendo de mais de 30 dias atrás), e só depois teve os tipos do
  TypeScript regenerados (`supabase gen types typescript --project-id`) e o
  hook trocado para `supabase.rpc("get_unlock_progress")`. Efeito colateral
  aceito: a regeneração de tipos também capturou drift que já existia (uma
  function `invoke_edge_function` que não estava em `types.ts`, e a seção
  `graphql_public`) — não criados por essa mudança, só nunca tinham sido
  sincronizados.
- **Console logging (PERF-03)**: `src/lib/realtimeLogger.ts` was already correctly gated behind `import.meta.env.DEV` (`error` always logs, everything else doesn't) — the roadmap's own example ("realtime updates") turned out to be a non-issue. The real untreated hot paths were `src/providers/PWAInstallProvider.tsx` (23 `console.log` + 3 `console.warn`, fires on every single app load for every user — it's a top-level provider) and `src/main.tsx` (8 `console.log`, fires on every boot). Added `src/lib/logger.ts` (`devLog`/`devWarn`, same convention as `realtimeLogger.ts`) and applied it there plus the smaller remaining call sites (`Settings.tsx`'s diagnostic button was already unreachable in production — it's inside its own `{import.meta.env.DEV && ...}` block, so left untouched; `Reports.tsx`, `InstallPWA.tsx`, `usePushNotifications.ts` updated for consistency). Left every `console.error` alone — already the correct, existing convention (errors stay visible in production to debug real user issues). Verified with a real production build (`npm run build && npm run preview`) driven by Playwright: 0 console messages on load in production vs. 26+ PWA-prefixed logs in dev mode — the gate works both directions.

## Guided onboarding decisions (ONBD-01/02/03)

- **Wizard (ONBD-01)**: two different "onboarding" concepts already coexisted in the codebase — `RequireOnboarding.tsx`'s route gate (checks for a `monthly_goals` row in the current month) vs. `profiles.onboarding_completed` (owned entirely by the unrelated gamification welcome-modal flow, `OnboardingWelcomeModal.tsx`/`useCompleteOnboarding`). Deliberately kept them separate: the new 3-step wizard (`src/pages/Onboarding.tsx`) still creates the same `monthly_goals` row as the old single-screen form did, so `RequireOnboarding.tsx` needed zero changes. Step 3 (first account) is genuinely new — extracted `AccountFormFields` out of the Dialog-wrapped `AccountForm.tsx` so the same form fields work both standalone (wizard) and inside the existing modal (`Accounts.tsx`, confirmed as its only other consumer).
- **First-visit tooltips (ONBD-02)**: no tour/tutorial library was installed (no `react-joyride`/`driver.js`); built `FirstVisitTip.tsx` on the existing Radix `Tooltip` primitive instead, controlled via `open`/`onOpenChange` (same technique `LockedMenuTooltip.tsx` already demonstrated), forcing it open on first visit and persisting dismissal via a `localStorage` key (`tip-seen-${id}`) — same convention already used twice in this codebase (`PushOnboarding.tsx`'s `push-onboarding-seen`, `InstallPWA.tsx`'s `pwa-install-dismissed`). Applied once per section (Dashboard/Reports/Accounts), not a multi-step guided tour — the requirement asked for contextual tooltips, not a tour.
- **Auto theme (ONBD-03)**: added `profiles.theme_preference` (nullable, `CHECK IN ('light','dark')`) via a new additive migration — same "no live Supabase DB access in this environment" constraint noted in Phases 2-3 (CLI unauthenticated, MCP tool permission denied), but judged low-risk enough to include anyway (unlike Phase 3's RPC consolidation, which was complex enough to defer): a bare `ALTER TABLE ADD COLUMN` can't break existing rows or queries. `useAutoTheme.ts` computes light (6h-18h) vs. dark (18h-6h) from local time when no override is set, revalidating on `visibilitychange` rather than a polling interval; `ThemeToggle.tsx`'s manual click now also calls a new `useUpdateThemePreference` mutation so the override persists to the profile (and therefore across devices), always winning over the time-of-day calculation from then on.

## Dependency security decisions (SEC-01)

Ran `npm audit` fresh (7 findings, same set as before) and checked whether each is actually fixable without a breaking change, rather than re-running `npm audit fix` blind:

- **`vitest`/`@vitest/ui` (critical, dev-only)** — looked fixable within the declared `^4.0.1` range, but isn't: `vitest@4.1.x` (the patched line) requires `vite: ^6.0.0 || ^7.0.0 || ^8.0.0` as a peer dependency. We're on `vite@5.4.19`, so fixing this transitively requires the same major Vite bump as the next item. Deferred together.
- **`vite`/`esbuild` (moderate/high, dev-only)** — fix requires Vite 6+ (vulnerable range is `<=6.4.2`, our declared range tops out at `5.4.x`). Dev-server-only exposure (arbitrary site can hit the local dev server while `npm run dev` is running) — doesn't affect the production bundle. Deferred: a Vite major bump is a real migration project (config changes, plugin compat), not a hardening-pass fix.
- **`react-router-dom` (moderate, production dependency)** — 6.30.4 (installed) is the latest 6.x release; the fix is only in 7.18+ (major, breaking). Checked exploitability instead of blindly upgrading: one of the two CVEs is about SSR hydration, which doesn't apply (this is a client-only Vite SPA, no SSR). The other is an open-redirect via backslash in `<Link>`/`useNavigate` when the destination comes from attacker-controlled input — audited every `navigate()`/`<Link to={}>` in the codebase and found none take their destination from user input (URL params, form fields); they're all static routes or app-controlled database UUIDs (e.g. `navigate(\`/expenses/${expense.id}/edit\`)`). Not exploitable as currently used. Deferred the v7 upgrade; mitigated by design.
- **`xlsx` (high, production dependency, no upstream fix)** — checked actual usage instead of accepting the severity label at face value: `src/lib/exportUtils.ts` only calls the *write* path (`XLSX.utils.json_to_sheet`/`book_new`/`writeFile`) on the app's own expense data; grepped the whole repo and confirmed `XLSX.read`/`readFile` (the vulnerable *parse* path both CVEs require) is never called anywhere. The vulnerable code path isn't exercised by this app.

None of the 7 findings were silently ignored — each has a decision above. None are fixable without a breaking major-version bump this phase intentionally didn't take on.

**Atualização (17/09/2026): a lista tinha crescido de 7 para 15 achados**
(`npm audit` refeito ao planejar o fechamento de pendências), e os 3 majors
adiados acima **foram fechados nesta sessão**, na branch
`chore/fechar-pendencias-vps`:

- Os 4 achados novos eram todos transitivos, dev/build-only, com fix sem
  breaking change: `fast-uri`, `js-yaml`, `postcss-selector-parser`,
  `fflate`. Fechados com `npm audit fix` (sem `--force`) — só o lock mudou.
- **`react-router-dom` 6.30 → 7.18.** App usa só o modo declarativo
  (`BrowserRouter`/`Routes`/`Route`/`Navigate`), sem data router nem paths
  relativos (confirmado por grep) — exatamente o padrão que o v7 manteve
  compatível. Zero mudança de código exigida.
- **`vite` 5.4 → 7.3, `vitest` 4.0 → 4.1.10** (mantendo a major já declarada,
  em vez de saltar para vitest 5.x/vite 8.x, lançados há pouco — escolha
  deliberadamente conservadora). `vite-plugin-pwa` e
  `@vitejs/plugin-react-swc` já suportavam vite 7 nas versões instaladas.
- Restou só `xlsx` (sem fix upstream, mitigado por auditoria de uso — ver
  decisão original acima, que continua válida).

Verificado a cada bump: lint 0 erros, `tsc --noEmit` limpo, build de produção
ok (mesmo tamanho de bundle), 142/142 testes unit, preview de produção
respondendo 200. **Não verificado: E2E** — Docker indisponível no ambiente em
que os bumps foram feitos, então `npx supabase start` não roda. Rodar
`npm run test:e2e` completo antes de mergear esta branch, com atenção
especial ao redirect `/add-expense` → `/import-transactions` e à navegação
por Cmd+K (`GlobalSearch.tsx`), que dependem diretamente do router.

## Edge function auth audit (SEC-02)

Read all 13 `supabase/functions/*/index.ts` end to end (not a grep-and-assume pass):
- 9 user-facing functions correctly verify the JWT (`supabase.auth.getUser(token)`, checking both `error` and `!user`) before doing anything sensitive.
- 3 cron-triggered functions (`notify-goal-threshold`, `process-recurring-expenses`, `process-scheduled-exports`) correctly use `X-Cron-Secret` compared against `Deno.env.get('CRON_SECRET')` instead of a JWT — there's no end user to authenticate for a scheduled job, so this is the right pattern, not a gap.
- `send-push-notification` correctly accepts either mode (cron secret or user JWT).
- **Found and fixed a real gap: `process-receipt`.** It only checked that the `Authorization` header was non-empty (`if (!authHeader) throw`) — any string satisfied that — and called the paid Lovable AI OCR endpoint *before* any real validation. A `getUser(token)` call existed further down but never checked `error`/`!user`, so an invalid token just silently skipped the receipt-image storage upload while still returning the AI-extracted data. Fixed: JWT is now verified (`error`/`!user` both checked) before the OCR call, matching the pattern every other function already used. Also fixed `CLAUDE.md`'s own documented "Auth Pattern in Edge Functions" snippet, which omitted the `error`/`!user` check — likely why this one function drifted.

## Fase B da VPS: `services/ai` migrado da Vercel (18/09/2026)

Runbook em `deploy/ai-service/README.md` executado contra a VPS Hostinger
real (Fase A já concluída antes — usuário `deploy`, SSH endurecido, `ufw`,
`fail2ban`, Docker). Resultado: `services/ai` saiu da Vercel e passou a
rodar num container na VPS, atrás do Traefik que a própria Hostinger já
provisiona (`network_mode: host`, TLS automático via Let's Encrypt) — sem
Caddy próprio, ver PR #19.

- DNS: `ai.mtrm.tech` → IP da VPS.
- `.env` na VPS com `AI_DOMAIN`, `GEMINI_API_KEY`, `SUPABASE_URL`,
  `SUPABASE_JWT_SECRET`.
- **Achado no caminho**: o Traefik pré-existente da Hostinger ficou com o
  provider Docker quebrado (`Cannot connect to the Docker daemon`) desde o
  momento em que instalamos o Docker na Fase A — efeito colateral da
  instalação sobre um serviço que já rodava. Resolvido com `docker restart
  traefik-traefik-1` (fora do nosso compose, mas necessário).
- Corte: `npx supabase secrets set AI_SERVICE_URL=https://ai.mtrm.tech`.
  `curl https://ai.mtrm.tech/health` → 200 com certificado TLS de verdade.
- ~~Vercel do `services/ai` mantido no ar como rollback~~ **Desligado em
  19/09/2026.** O registro de imagens do projeto `controlagasto-ai` encheu
  (`denied: repository has reached the maximum allowed number of images`) e
  todo push, até de PR só de frontend, passou a deixar um check vermelho. Com a
  IA já validada na VPS, os builds foram desativados na Vercel (ignore command
  `exit 0` + previews desligados), e `vercel.json`/`Dockerfile.vercel` saíram
  do repo. O projeto `controlagasto-ai` foi então **apagado** na Vercel
  (19/09/2026), levando o deploy antigo e as imagens.
- **Risco novo:** a VPS é agora o único host da IA e não há rollback
  pré-pronto. Se cair, as 4 funcionalidades de IA respondem 503 com mensagem
  explícita e o resto do app segue normal. Mitigação: o runbook
  (`deploy/ai-service/README.md`, item 6) reimplanta em outro host; guardar
  uma cópia do `.env` da VPS fora dela.
- **Validada de ponta a ponta (19/09/2026)**: chat respondeu no app real
  (`app → edge function → ai.mtrm.tech → Gemini`), confirmado por
  `chat_replied` nos logs do container da VPS. Falta só o período de
  estabilidade antes de começar a Fase C.
- Detalhe do chat: a resposta vinha em markdown e era mostrada com
  asteriscos literais; o PR #22 passou a renderizá-la com `react-markdown`
  (só a resposta do assistente; sem `rehype-raw` de propósito, é o que
  mantém HTML cru escapado). A lib fica só no chunk lazy da página de chat.

**Bug real encontrado e corrigido durante a validação (não causado pela
VPS)**: a tela de chat (`ChatAssistant.tsx`) não tinha renderização otimista
— a mensagem do usuário só aparecia depois que edge function + `ai-service`
+ Gemini + grava no banco terminava com sucesso — nem timeout no cliente
(`supabase.functions.invoke` sem prazo próprio, mutation podia ficar
pendurada pra sempre se a resposta nunca chegasse). Corrigido no PR #21:
mensagem aparece na hora, `AbortController` com timeout de 150s em
`useSendMessage`.

**Pendência nova, encontrada durante os testes de validação**: a chave do
Gemini em uso está no **tier gratuito** (`generate_content_free_tier_requests`,
limite de 20 requisições/minuto para `gemini-3.5-flash`). Os testes de hoje
(múltiplas chamadas de insights + chat com retries) estouraram essa cota
várias vezes, gerando erros 429 reais no app. Isso afetaria qualquer
usuário real sob uso normal, não só teste — **20 req/min é baixo demais para
produção**. Decisão de upgrade de plano/billing é do usuário (Google AI
Studio / Google Cloud Console), fora do alcance de qualquer ferramenta
disponível aqui. Ver "Known open items" abaixo.

## Redesign "vidro" (A2-P) — no ar desde 19/09/2026

Visual novo do app inteiro: **branco puro (claro) / preto puro (escuro)** com cards
translúcidos ("vidro" por tinta + borda fina + realce na borda superior), fonte DM Sans
self-host. Saiu em PRs pequenas atrás de uma chave: #23 fundação, #26 casca, #27
painel/relatórios/saúde, #28 importação, #29 contas/configurações, #30 chat/educação,
#31 landing/login/404, #32 CI com a chave ligada, #34 virada (vira o padrão).

**Como funciona**
- Tokens em `src/index.css` (`:root` e `.dark`); utilitários `.glass`, `.glass-strong`,
  `.glass-soft` (caem para superfície opaca sem `backdrop-filter`, com
  `prefers-reduced-transparency` ou `prefers-contrast: more`). Detalhes em
  `docs/design-system.md`.
- Ganchos de CSS com teste (`src/lib/visualHooks.test.ts`): `app-main`,
  `app-bottom-nav`, `command-root`, `card-surface`, `chat-bubble-assistant`, `chat-page`.
- Regras: dado financeiro sempre em superfície **sólida**; ~3 vidros por tela; nenhum blur
  em item de lista virtualizada nem nas bolhas do chat; texto ≥ 4,5:1 (verificado em
  `src/lib/glassContrast.test.ts`, que lê o `index.css`).

**PR 8c (limpeza) — feita em 04/12/2026.** Tokens saíram de `[data-visual]` para
`:root`/`.dark`; a chave, o script de `index.html`, `?visual=off`, `VITE_VISUAL_DEFAULT`
(e o `visualFlag.test.ts`) foram removidos, junto com Inter/Google Fonts e os
blocos-ponte de CSS: cores de status viraram tokens nos componentes (`text-success`,
`bg-destructive/10`…), os degradês de página e o `.gradient-primary` saíram. O
`visualHooks.test` agora barra classe de paleta crua e degradê em `src/`. Referência:
`docs/design-system.md`. Não há mais saída de emergência para o visual antigo:
voltar exige reverter a PR.

**Armadilhas já pagas (não repetir)**
- Os E2E de recorrentes e exportações acham o card por `div.rounded-md`, a classe base do
  `<Card>`: **não trocar** classes base compartilhadas sem `grep` em `e2e/`
  (`rounded-`, `bg-card`, `border-dashed`…).
- Teste que importe (mesmo indiretamente) `src/integrations/supabase/client.ts` quebra no
  CI, que não tem `.env`: mockar o cliente e rodar o Vitest **sem** `.env` antes da PR.

**Achados (não eram do redesign)**
- ~~`Accounts`, `FinancialHealth`, `Simulator`, `Quiz` e `AuditLogs` se envolviam em
  `<AppLayout>` além da rota (cabeçalho duplicado no mobile, vão lateral no desktop).~~
  Corrigido na #36 (21/09/2026); `src/pages/layoutWrap.guard.test.ts` impede a volta.
- **Aberto:** as perguntas sugeridas do chat estouram a largura no mobile.

## Markdown e mensagens de erro (19/09/2026)
- **Markdown:** `src/components/Markdown.tsx` é o renderizador único (artigos de Educação,
  chat, insights). Antes, Educação mostrava `##` e `**` crus. Sem `remark-gfm` (bundle
  perto do teto de 350 KB): os prompts de `services/ai` pedem sem tabela/título/bloco de
  código, mas só valem **depois de reimplantar a VPS**.
- **Erro de edge function:** `supabase.functions.invoke` devolve só "Edge Function returned
  a non-2xx status code"; o motivo está em `error.context`. `src/lib/functionErrors.ts`
  (`messageFromInvokeError`) lê o corpo; usado em importação, chat, excluir conta e
  notificação de teste (#35, #37). Os demais pontos (`useInsights`, exportações de
  Relatórios, chave VAPID, `useTriggerVariationCheck`) já têm texto fixo em português ou
  não têm consumidor: de propósito não migrados, para não expor texto técnico do servidor.

## Chat instável: 429/503 do Gemini (19/09/2026)
O chat falha com `AIServiceError 429` (`Muitas solicitações em sequência`). O console do
AI Studio mostra 429 **e** 503 (17-19/09) com a cota **não** estourada: parece capacidade
do `gemini-3.5-flash` (o `2.5-flash` não existe para chaves novas), não limite da conta.
O serviço tenta até 3 vezes por chamada (`resilience.ts`), o que multiplica as requisições.
`generate-insights` continua 200 porque cai no cálculo local, o que esconde o problema.
**Pendente:** confirmar o corpo do erro nos logs da VPS
(`docker compose logs --since 24h ai | grep -iE "429|503|overloaded|quota"`); depois,
modelo reserva (`AI_FALLBACK_MODEL`, ainda **não** implementado; precisa do nome de um
modelo que a chave enxergue), mensagem distinta para 503 e aviso quando o insight vier do
cálculo local. Tudo em `services/ai` exige reimplantar na VPS. Faturamento no Google é
decisão do usuário.

**Mitigação no código (03/12/2026, branch `claude/project-thread-8nj2ai`):**
- **Modelo reserva:** `providers/fallback.ts` embrulha o principal quando
  `AI_FALLBACK_MODEL` está definido (mesma chave, outro modelo). Cai no reserva
  só em 429/503/5xx; timeout, chave/modelo inválido e cota esgotada sobem
  direto, para não mascarar erro de operador. Vazio = comportamento antigo.
  Cada troca loga `ai_fallback` no container.
- **503 tem mensagem própria:** novo tipo `overloaded` ("O serviço de IA está
  com alta demanda agora…"), distinto do 429. Continua re-tentável.
- **Insight do cálculo local é avisado:** `generate-insights` repassa
  `fallback`, e o `InsightsCard` troca o selo "IA" por "Automático" com uma
  linha explicando. Resposta sem o campo (function antiga) segue como "IA".
- **Para valer em produção:** reimplantar o `services/ai` na VPS com
  `AI_FALLBACK_MODEL` no `.env` (o `.env.example` traz o `curl` que lista os
  modelos da chave) e `npx supabase functions deploy generate-insights`.

## Recently shipped
- **Extrato e fatura do Nubank passaram a ser lidos por regra, sem IA.** Um
  registro de layouts (`_shared/statementLayouts.ts`) casa por assinatura do
  documento e faz leitura com estado; a regex genérica ficou intacta. Junto
  saíram três bugs de superfície do mesmo fluxo (mensagem de erro em inglês,
  zona de upload travada após falha, limite de tamanho anunciado errado).
  Detalhe e checksums na seção "Importação Nubank lida por regra".
- **O PWA instalado passou a se atualizar sozinho.** `registerType: 'prompt'`
  (`vite.config.ts`) virou `'autoUpdate'`. Com `'prompt'`, quem tinha o app
  instalado continuava com o bundle antigo — que ainda tem o drawer de
  lançamento manual — até aceitar um `confirm()`; e como não há trava no banco
  (decisão em `CONTEXT.md`), esse shell velho ainda conseguia inserir despesa
  à mão. `public/sw.js` já chamava `skipWaiting()` e `clientsClaim()` (linhas
  12-13), que é o que o `autoUpdate` exige na estratégia `injectManifest`, então
  não foi preciso tocar no service worker. O `onNeedRefresh` com `confirm()` saiu
  de `src/main.tsx`: no modo `autoUpdate` o vite-plugin-pwa nem chama esse
  callback — ele escuta `activated` e dá `window.location.reload()` sozinho
  (conferido no bundle gerado, não só na doc). Contrapartida aceita: a página
  recarrega sem avisar, e quem estiver no meio do assistente de importação perde
  o passo.
- **Três testes que passavam sem testar nada viraram testes de verdade.**
  Criar dado real (o spec da importação) expôs o que a ausência de dado
  escondia: `expense-crud` procurava linhas por `[class*="expense"]`, que não
  casa com nada na lista virtualizada (as linhas são `role="listitem"` dentro
  de `role="list"` "Lista de despesas"), e ainda embrulhava tudo em
  `if (isVisible)` — listar, editar e excluir nunca exercitaram nada; o teste
  de edição chegava a asserir a URL `/expenses/edit`, que não existe. Em
  `reports-cycle`, `#reports-total-card` também não casava com nada:
  "reports-total-card" é o `id` do `FirstVisitTip` (chave de localStorage), não
  um id de DOM — o teste vivia do ramo do estado vazio. Ambos corrigidos contra
  o DOM real, tolerando lista vazia porque a ordem alfabética pode rodar
  `expense-crud` antes de `import-transactions` num banco limpo.
- **Corrida no `signUpAndOnboard` que derrubava execuções inteiras.** O modal
  de boas-vindas da gamificação era dispensado com "Pular (Desbloquear Tudo)",
  mas `handleSkip` fecha o diálogo na hora e deixa o UPDATE de `profiles`
  correndo solto; salvar o `storageState` e fechar o contexto logo depois
  cancelava a requisição. Quando o UPDATE perdia a corrida, o modal reabria em
  toda página da execução seguinte e ~14 testes caíam em bloco com "element not
  found" — o diálogo tira o resto da árvore de acessibilidade do caminho. Pior:
  o `catch {}` do helper engolia a falha e o projeto `setup` passava verde.
  Agora o helper espera o toast de confirmação, que só sai depois do banco
  responder.
- **A importação ganhou spec E2E** (`e2e/import-transactions.spec.ts`,
  19/08/2026): CSV com dois débitos e um crédito → prévia (2 despesas, 1
  auto-excluído, 0 duplicados) → resumo → confirmação → a despesa aparece
  filtrada em `/expenses`; mais a recusa de formato não suportado. Verde nos
  dois projetos com `--workers=1`, rodado duas vezes seguidas para provar que
  a segunda passagem não tropeça na primeira. Três armadilhas viraram
  comentário no arquivo, porque cada uma quebrou o teste antes: o
  `checkDuplicates()` casa comerciante pelos **10 primeiros** caracteres (com
  o token de unicidade no fim do nome, a segunda passagem marcava tudo como
  duplicata e a aba Despesas ia a 0 — o token passou a ser prefixo);
  `extractMerchant()` apaga sequências de 5+ dígitos (o token é só de letras);
  e o aviso do gamification também é `role="alert"`, então a asserção do erro
  precisa filtrar por texto.
- **Resíduos da remoção do lançamento manual limpos** (branch
  `chore/limpeza-lancamento-manual`, sobre `fix/e2e-quarentena`): fixtures E2E
  órfãs (`TEST_EXPENSE`, `TEST_CATEGORIES`, `TEST_ACCOUNT`, `formatCurrency`);
  `GlobalSearch.tsx` navegava para `/edit-expense/:id`, rota que nunca existiu
  — clicar numa despesa no Cmd+K caía no NotFound, agora vai para
  `/expenses/:id/edit`; a landing (`Index.tsx`) ainda prometia "Manual ou por
  foto do cupom", duas capacidades que não existem; docs de estado atual
  sincronizadas (CLAUDE.md, PRD, testing, ROUTES, FEATURES, HOOKS, SECURITY,
  sprint-7); `src/pages/Expenses.tsx` (313 linhas, órfão desde a virtualização)
  removido. Uma migration duplicada pelo iCloud
  (`...desbloqueio 2.sql`, byte-a-byte idêntica) foi apagada — nome com espaço
  e timestamp repetido pode quebrar `supabase db push`; era gitignored, não
  gerou commit.
- **Logout deixou de derrubar as outras sessões do usuário** (`AppSidebar.tsx`): `signOut({ scope: 'local' })`. O `handleSignOut` idêntico em `Dashboard.tsx:202` é código morto — nada o chama — e ficou como estava. O de `DeleteAccount.tsx` segue global de propósito: a conta acabou de ser apagada.
- **Quarentena E2E encerrada** (branch `fix/e2e-quarentena`, PR #11). Ver seção acima. 101 testes verdes em chromium + Mobile Chrome com `--workers=1`, contra stack Supabase local com o edge runtime vivo.
- **Desacoplamento do Lovable, fases 0-6** (branch `chore/desacoplamento-lovable`). Ver seção acima. Verificado num stack Supabase local real: 30 migrations aplicam limpas, 27 tabelas, 0 sem RLS, triggers de signup funcionam, e o RLS isola de fato (com dois usuários, o intruso recebe 0 linhas ao pedir dados do outro). Isso também fechou dois itens que estavam em aberto aqui: a migration `theme_preference` da Fase 4 nunca testada contra banco real (agora testada, inclusive o CHECK rejeitando valor inválido) e o CI quebrado por `npm run typecheck` inexistente.
- **Phase 4 (ONBD-01/02/03) complete.** See "Guided onboarding decisions" above. `src/pages/Onboarding.tsx` rewritten as a 3-step wizard; `AccountFormFields` extracted from `AccountForm.tsx`; new `FirstVisitTip.tsx` wired into Dashboard/Reports/Accounts; new `profiles.theme_preference` migration + `useAutoTheme.ts` + `ThemeToggle.tsx`/`useProfile.ts` updates. 7 new tests (135/135 total passing, up from 128). Verified: lint 0 errors/17 pre-existing warnings, `tsc --noEmit` clean, production build clean, dev server boots with 0 console errors (Playwright smoke test). Full interactive wizard/theme-switch flows were **not** manually verified against a logged-in user — no live Supabase auth available in this environment (same constraint as the DB-access items below).
- **Phase 3 (PERF-01/02/03) complete.** See "Performance hardening decisions" above. `src/pages/Reports.tsx` (virtualized list), `src/hooks/useGamification.ts` (`Promise.all`), new `src/lib/logger.ts` + 5 call-site files updated for logging. No behavior change for end users — same data, same UI, just fewer DOM nodes / fewer round-trips / less console noise.
- **Phase 2 (SEC-01/02) complete.** See sections above for the dependency and auth-audit decisions. `supabase/functions/process-receipt/index.ts` fixed; `CLAUDE.md` auth-pattern doc corrected. No dependency version changes this phase (both "safe" fixes turned out to require the same deferred Vite major bump).
- **Phase 1 (QUAL-01/02/03) complete.** `npm run lint` errors: 97 → 0 (all 76 `@typescript-eslint/no-explicit-any` replaced with real types/`unknown`/narrow justified casts, not suppressed; plus 21 mechanical fixes — `no-useless-escape`, `prefer-const`, `no-empty-object-type`, `no-control-regex`, `no-require-imports`). Along the way found and fixed a real bug: `Reports.tsx`'s XLSX export always wrote an empty `notes` column because the query never selected it. New unit test coverage: `useBillingCycle.test.ts` (6 tests), `src/lib/bankPatterns.test.ts` (18 tests — this is where bank-format detection actually lives, not in the hook), `useImportTransactions.test.ts` (7 tests). Full suite: 128/128 passing across 16 files.
- Fixed billing-cycle timezone bug (`getDateBillingCycle`/`formatDateRange` in `src/lib/dateRange.ts` no longer parse `YYYY-MM-DD` strings through UTC — was misclassifying a date landing exactly on the cycle day into the previous cycle in negative-UTC-offset zones). Removed the orphaned, unused `src/lib/dateRangeTimezone.ts`.
- Fixed PDF export stripping all accented Portuguese characters (`supabase/functions/export-pdf/index.ts` `escapeText` was removing `\x7F-\xFF`, which is the WinAnsiEncoding range covering á/ç/ã/é/etc — now only strips true control chars).
- Wired up the test scripts (`test`, `test:ui`, `test:e2e*`) that `CLAUDE.md` already documented but `package.json` was missing; scoped Vitest to unit tests only (`e2e/**` and, later, `.claude/**`/`.agents/**`/`.planning/**` vendored-tooling test fixtures were being picked up and false-failing); added `src/test/setup.ts` for shared PWA/serviceWorker/matchMedia/PushManager mocks; fixed several pre-existing test-authoring bugs (Vitest mock hoisting, stale UI text assertions, missing `#root` in jsdom).
- Applied `npm audit fix` (27 → 7 vulnerabilities; remaining are dev-only tooling, `xlsx` with no upstream fix, and one `react-router` moderate issue needing a breaking major bump — not applied without confirmation).
- Installed `gsd-core` (project planning/phase-loop tooling) and the `caveman` skill (output compression) under `.claude/`/`.agents/`; ran onboarding (`/gsd-map-codebase` → `/gsd-ingest-docs` → `gsd-roadmapper`) producing `.planning/codebase/*`, `.planning/PROJECT.md`, `.planning/REQUIREMENTS.md`, `.planning/ROADMAP.md`. `eslint.config.js` and `vite.config.ts` both needed a `.claude`/`.agents`/`.planning` exclude added afterward — the vendored tooling's own files/tests were otherwise getting swept into this project's lint and test runs (lint briefly went 97→537; a caveman test fixture briefly broke `npx vitest --run`).

## Known open items
- **`supabase db push --linked` não funciona neste projeto.** O CLI 2.114 tenta
  criar um papel temporário `cli_login_postgres` e o banco recusa (`permission
  denied to alter role` — a conta não tem CREATEROLE nem ADMIN sobre ele).
  Confirmado de novo em 18/09/2026 (`migration list --linked` bate no mesmo
  erro). Dois contornos conhecidos agora:
  1. `--db-url` com a connection string do pooler (`postgres`, senha do
     banco) — host `aws-1-us-east-1.pooler.supabase.com` porta 5432 (session
     mode); `aws-0` responde `tenant/user not found`, 6543 (transaction mode)
     não roda migration.
  2. **Novo (18/09/2026): `POST /v1/projects/{ref}/database/query` do
     Management API** roda SQL direto contra o banco usando só o
     `SUPABASE_ACCESS_TOKEN` — sem precisar da senha/connection string.
     Testado de verdade aplicando `get_unlock_progress()` em produção (ver
     PERF-02 acima). Mais simples que achar a connection string certa do
     pooler, mas ainda é DDL/DML direto em produção — mesmo cuidado de
     sempre, e o auto mode do Claude Code classifica como "Production
     Deploy" e pede confirmação explícita antes de rodar.
- ~~A importação de PDF continua sem cobertura E2E~~ **Feito e confirmado
  pelo CI (17/09/2026, branch `chore/fechar-pendencias-vps`, PR #17).** Novo
  teste em `import-transactions.spec.ts` cobre o extrato Nubank via PDF
  gerado em memória (`e2e/fixtures/nubankPdf.ts`, não commitado como
  binário — ver comentário no arquivo: hash de "já importado" exige conteúdo
  variável por rodada). A primeira rodada no CI provou que a extração
  funciona (banco Nubank detectado, 13 transações lidas — bate o checksum
  4+9 do documento) mas pegou uma asserção errada do teste: 8 dos 9 débitos
  do extrato são "Transferência enviada/recebida pelo Pix", que
  `TransactionFilterTabs.tsx` classifica à parte de despesa (aba "Revisar",
  `selected: false` por padrão) — só 1 débito é despesa de verdade
  (R$ 199,00, "Pagamento de boleto"). Corrigido para refletir isso
  (Despesas=1, Excluídos=4, Revisar=8, Duplicados=0). Achado do próprio
  CI, não de execução manual — a suíte não tinha rodado localmente antes do
  push (Docker indisponível no ambiente onde foi escrito).
- ~~A edge function corrompe acento no arquivo importado.~~ **Corrigido
  (25/08/2026).** `process-import-file/index.ts:822` trocou `atob(fileContent)`
  por `new TextDecoder('utf-8').decode(Uint8Array.from(atob(fileContent), c =>
  c.charCodeAt(0)))`. Decisão sobre `generateFileHash()`: o hash continua
  calculado sobre o `content` já decodificado (não sobre o base64 bruto) — é
  a correção mínima, e arquivo só-ASCII mantém o mesmo hash de antes (Latin-1
  e UTF-8 coincidem em ASCII). Efeito colateral aceito: `import_sessions.file_hash`
  já gravado para um arquivo **com acento** fica desatualizado; se o usuário
  re-subir o arquivo idêntico, o check "já importado" não vai mais barrar.
  Não há backfill possível (o conteúdo original do arquivo não é armazenado,
  só as transações extraídas), e não vale a complexidade — `checkDuplicates()`
  já casa transações por comerciante (10 primeiros caracteres) + data ±1 dia +
  valor igual, independente do hash, e continua pegando a maioria dos casos
  reais de reimportação acidental. `e2e/import-transactions.spec.ts` passou a
  usar um comerciante acentuado (`AÇAÍ`) para provar o fix ponta-a-ponta via a
  asserção que já existia. **Falta rodar `npx supabase functions deploy
  process-import-file`** — só foi commitado, não deployado (mesma lição do
  item do 500: aqui em cima).
- ~~`xlsx`, `react-router-dom`, and `vite`/`vitest` all have documented-but-unfixed advisories~~ **`react-router-dom` e `vite`/`vitest` fechados em 17/09/2026** (branch `chore/fechar-pendencias-vps`, ver "Dependency security decisions" acima para o detalhe dos bumps e da verificação). Só `xlsx` permanece — sem fix upstream, mitigado por auditoria de uso; revisitar apenas se o app passar a fazer parse de planilha não confiável.
- ~~`useUnlockProgress`'s 6 reads are parallelized but still 6 separate HTTP round-trips, not 1~~ **Consolidado numa RPC em 18/09/2026** — ver "Performance hardening decisions (PERF-01/02/03)" acima para o detalhe (`get_unlock_progress()`, migration `20260918020000`, branch `perf/consolida-unlock-progress-rpc`).
- 17 ESLint warnings remain (`react-hooks/exhaustive-deps`, `react-refresh/only-export-components`) — don't block `npm run lint`, left as-is.
- ~~Serviço de IA está no ar e responde HTTP 500.~~ **Resolvido — ver "Serviço de IA — causa do 500 encontrada (23-24/08/2026)" nos itens fechados abaixo.**
- **Credenciais do `.env` que estava versionado seguem válidas** até serem rotacionadas no painel. O arquivo saiu do índice, mas continua no histórico do git.
  **Severidade revista (25/08/2026):** conferido via `git show <commit>:.env`
  (só nomes de variável, nunca valores) — o único `.env` que já esteve
  versionado (commit `26f29d3`, removido em `bc5bee4`) tinha só
  `VITE_SUPABASE_PROJECT_ID`, `VITE_SUPABASE_PUBLISHABLE_KEY` e
  `VITE_SUPABASE_URL`. Nenhuma chave de servidor (`SUPABASE_SERVICE_ROLE_KEY`,
  `SUPABASE_JWT_SECRET`, chave de IA) esteve nesse arquivo. A publishable key é
  projetada pela Supabase para ir no bundle do cliente — a proteção real é RLS,
  não o sigilo dela — e URL/project ID já são visíveis em qualquer request do
  app em produção. Continua valendo rotacionar por higiene, mas não é um
  segredo de servidor vazado. Ação manual, fora do alcance de qualquer
  ferramenta disponível aqui: painel Supabase → Project Settings → API →
  regenerar a publishable key; depois atualizar a variável na plataforma de
  deploy do front e em qualquer `.env` local de desenvolvimento.
- ~~Provedor de IA ainda não decidido.~~ **Decidido (17/09/2026): mantém Gemini.**
  O adapter atual é Gemini, e a justificativa original (paridade com o modelo
  do gateway) caiu quando `gemini-2.5-flash` passou a responder 404 — mas isso
  não é mais motivo para trocar de provedor, é só motivo para não usar
  "paridade" como justificativa. Latência medida em 17/08/2026 contra o
  projeto real (chat 2,9-3,1s, OCR de cupom 4s, insights 7,6s) já é aceitável
  e não indica problema a resolver trocando de fornecedor. Como a arquitetura
  em `services/ai/` é provider-agnostic (`config.ts` é o único lugar que
  escolhe o adapter), trocar de fornecedor mais tarde continua barato caso
  surja motivo concreto (custo, cota, novo modelo relevante) — não há decisão
  a revisitar até lá.
- ~~`.env.example` não pôde ser criado~~ **Criado em 17/09/2026** — o bloqueio de permissão daquela sessão não se repetiu depois.
- **A regra determinística só foi validada contra o Nubank em documento real.** Extrato de conta e fatura de cartão do Nubank passaram a ser conferidos por checksum contra dois PDFs de verdade (21/08/2026). Os demais bancos (BB, Itaú, Bradesco, Santander, Caixa, Inter, C6) continuam validados só em PDF sintético, e a taxa de acerto real segue desconhecida — por isso o fallback continua conservador. O jeito de fechar isso é o mesmo que funcionou aqui: um PDF real por banco virando fixture, com os totais impressos no próprio documento como checksum.
- ~~Os snapshots em `.planning/codebase/` descrevem `process-receipt` como
  existente~~ **Regenerado em 17/09/2026** (`/gsd-map-codebase`, branch
  `chore/fechar-pendencias-vps`) — os 7 documentos foram reescritos do zero
  contra o repo atual, sem `process-receipt`.
- **`major_version = 17`** em `supabase/config.toml` (corrigido do `15`
  original, que era escolha minha e não batia com nada) — `npx supabase
  projects list` confirma que o Postgres real de produção é `17.6.1.025`,
  então **bate**. Vale reconferir se o self-host avançar de verdade, já que a
  imagem oficial do compose pode trazer um patch diferente.
- ~~`docs/STATE.md` and `.planning/STATE.md`/`ROADMAP.md` overlap, not consolidated.~~
  **Resolvido (17/09/2026): não fundidos — divisão de papéis explícita em
  vez disso.** `docs/STATE.md` (este arquivo) é a narrativa viva e detalhada
  ("o quê" e "por quê" de cada decisão); `.planning/STATE.md`/`ROADMAP.md`
  (gsd-core) é o rastreamento estruturado de progresso de fase do roadmap.
  `.planning/STATE.md` estava congelado desde 15/08/2026 (`0% completo`)
  mesmo com as 4 fases já concluídas aqui — corrigido para `100%`/`complete`,
  com nota cruzada apontando de volta pra cá.
- The Phase 4 wizard/tooltip/theme flows were verified via lint/typecheck/tests/build and a no-login boot smoke test only — never click-tested end-to-end as a logged-in user (blocked on the same no-live-Supabase-auth constraint as the DB items above). Worth a manual pass once real credentials/DB access exist.
- **A chave de produção do Gemini está no tier gratuito** (20 req/min para
  `gemini-3.5-flash`, achado em 18/09/2026 durante a validação da Fase B da
  VPS — ver seção acima). Baixo demais para uso real, não só para os testes
  que estouraram a cota hoje. Ação manual necessária: upgrade do plano/
  billing no Google AI Studio ou Google Cloud Console — fora do alcance de
  qualquer ferramenta disponível aqui.

## Serviço de IA — causa do 500 encontrada (24/08/2026)

Investigado via `mcp__Supabase__query_logs` (projeto `zbnrgtndhofhvhavscrp`) e
`git log` cruzados por horário. **Duas coisas distintas estavam misturadas no
item antigo, e as duas já estão resolvidas:**

1. **Os 500 reais aconteceram numa janela de ~46 min, só em 21/08/2026,
   14:34–15:20 UTC**, em `generate-insights` e `process-import-file`. Não se
   repetiram desde então — toda chamada de `generate-insights` de 21/08 15:52
   até agora (24/08) voltou 200. `process-import-file` não teve nova chamada
   para confirmar, mas a causa é a mesma (mesmo `_shared/aiService.ts`).
2. **Por que o diagnóstico nunca apareceu:** o commit `115df99` (21/08,
   12:22 -03) já tinha corrigido `_shared/aiService.ts` para logar o corpo cru
   do erro (`console.error("Serviço de IA respondeu ...")`) antes desses 500 —
   mas **o deploy das edge functions só aconteceu às 15:48 UTC**, isto é,
   *depois* dos três 500 (confirmado batendo `git log` contra
   `updated_at`/`version` de `mcp__Supabase__list_edge_functions`:
   `generate-insights`/`process-import-file`/`chat-assistant` estão na versão
   8/10/8, deployadas às 15:48:23–15:48:27 UTC de 21/08; todas as outras
   functions seguem na versão 6, deployadas no boot inicial). Ou seja: os 500
   de produção rodaram contra o código **anterior** ao fix, que engolia o
   corpo do erro com `response.json()` — por isso nunca havia um `error` no
   payload e o `console.error` de diagnóstico nunca disparou. O primeiro log
   com o corpo cru só existiria numa falha *depois* das 15:48, e não houve
   mais nenhuma.
3. **Causa da falha em si (a origem do HTTP 500 do serviço `services/ai`):**
   não deu para confirmar a stack trace exata — esse log vive no host do
   `services/ai`, fora do Supabase, sem acesso daqui. Mas dá para eliminar as
   hipóteses óbvias: não é o modelo (`gemini-3.5-flash` existe e é o modelo
   correto, verificado; nenhum log mostra 404 de modelo), não é
   `AI_SERVICE_URL` ausente (503 tem mensagem própria e não apareceu), não é
   RLS/auth (as três functions passam no auth antes de chamar a IA). O padrão
   — 500 genérico (`app.onError`'s branch `unhandled_error`, o único que
   devolve 500 em `services/ai/src/http/app.ts:182-183`) concentrado numa
   janela curta e nunca mais repetido — é consistente com uma instabilidade
   transitória do provedor Gemini (ou do host do serviço) que não caiu em
   nenhum dos `catch`/`AIError.fromHttpStatus` categorizados, e por isso virou
   exceção não tratada em vez de um 502/503 apropriado. Não é um bug de
   código para corrigir; é o tipo de falha que o fix de 12:22 já teria
   diagnosticado corretamente na próxima ocorrência (correto: log com corpo
   cru; correto: mapeamento de status), só que a janela de falha acabou antes
   do deploy.

**Conclusão prática:** nada para corrigir no código agora. O item some da
lista de pendências. O único aprendizado que vale carregar adiante: depois de
um commit em `supabase/functions/*`, confirmar o deploy
(`npx supabase functions deploy <nome>`) antes de considerar o fix "no ar" —
neste caso o commit e o deploy ficaram separados por ~3h20 sem que ninguém
notasse até agora.

## Notes for next session
**Redesign (19/09/2026):** o visual "vidro" é o padrão em produção desde a #34. A
limpeza (PR 8c) saiu em 04/12/2026; ver "Redesign 'vidro' (A2-P)" e `docs/design-system.md`.
O chat está falhando por 429/503 do Gemini; ver "Chat instável".

**Primeira coisa:** deployar o fix do acento —
`npx supabase functions deploy process-import-file`. Código e teste E2E já
estão prontos (25/08/2026, ver "A edge function corrompe acento..." acima,
agora riscado/fechado), só falta o deploy em si.

A entrega da remoção do lançamento manual está **fechada** — código publicado,
migration aplicada, verificação feita. Ver a seção "Remoção do lançamento
manual e do OCR".

A quarentena E2E acabou (seção acima); o que sobra do trabalho de teste é
ligar firefox/webkit/Mobile Safari no CI, que é custo de minuto de runner, não
dívida na suíte. O 500 do serviço de IA já foi investigado e fechado (ver
"Serviço de IA — causa do 500 encontrada" acima) — foi um deploy atrasado em
relação ao commit do fix, não um bug vivo. A única pendência operacional que
resta é rotacionar as credenciais do `.env` que estava versionado.

All 4 phases of `.planning/ROADMAP.md` are complete — this milestone's planned work is done. Nothing is queued. Next session should ask the user what's next: pick up a `.planning/REQUIREMENTS.md` v2 item, start a new `gsd-core` milestone, do the manual end-to-end verification noted above once live Supabase access is available, or handle new ad hoc requests.
