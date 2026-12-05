# Decision Context

Log of non-obvious decisions and the reasoning behind them — the "why," not the "what" (git history already has the what). Add an entry whenever a decision is made that isn't self-evident from reading the code.

## Format
```
### YYYY-MM-DD — Short title
**Decision:** what was decided
**Why:** the constraint or reasoning that drove it
**Alternatives considered:** (optional)
```

---

### 2026-08-19 — A remoção do lançamento manual não estava em produção
**Decisão:** tratar a entrega (merge do PR #11) como o trabalho, não reescrever a remoção.
**Por quê:** o commit `e3288cc` que remove `AddExpense.tsx`, `QuickAddExpense.tsx` e
`FABAddExpense.tsx` existe desde 19/08 10:45, mas vive **só** na branch
`fix/e2e-quarentena` — `git branch -a --contains e3288cc` retorna essa e mais nenhuma.
`origin/main` ainda tem os três arquivos, e a Vercel publica `main`. Foi por isso que o
drawer "Adicionar Despesa" continuava aparecendo no app publicado depois de a remoção
estar "pronta". O `dist/` local, buildado às 10:44, também não continha a remoção.
**Lição:** "está removido no código" e "está removido no produto" são estados diferentes.
Ao investigar por que uma funcionalidade removida ainda aparece, checar `--contains`
antes de reabrir o código.

### 2026-08-19 — Entrada de gasto sem trava no banco
**Decisão:** a exclusividade da importação como porta de entrada fica na aplicação; nada
de policy RLS exigindo `source = 'import'` em `expenses`.
**Por quê:** decisão do dono do produto. A policy de INSERT segue exigindo só
`auth.uid() = user_id`.
**Consequência aceita:** sem trava no banco, qualquer cliente com uma sessão válida
consegue inserir em `expenses` — inclusive um bundle antigo que ainda tenha o formulário.
Isso motivou a decisão seguinte (`autoUpdate` no service worker), que fecha a janela do
lado do cliente em vez do lado do banco.
**Alternativas consideradas:** RLS por `source` — recusada; a garantia fica na aplicação.

### 2026-08-19 — PWA passa a atualizar sozinho
**Decisão:** `registerType: 'prompt'` → `'autoUpdate'` em `vite.config.ts`, e o
`onNeedRefresh` com `confirm()` sai de `src/main.tsx`.
**Por quê:** era a única forma de fechar a brecha deixada pela decisão acima sem recorrer
à trava por RLS, que foi recusada. Com `'prompt'`, quem tinha o PWA instalado seguia com o
bundle antigo — que ainda tem o drawer de lançamento manual — até aceitar um `confirm()`,
e esse shell velho continuava inserindo despesa à mão. `public/sw.js` já chamava
`skipWaiting()` e `clientsClaim()` (linhas 12-13), que é exatamente o que o `autoUpdate`
exige na estratégia `injectManifest`, então o service worker não precisou mudar. No modo
`autoUpdate` o vite-plugin-pwa **não** chama `onNeedRefresh`: ele escuta `activated` e dá
`window.location.reload()` — conferido no bundle gerado, não só na documentação.
**Consequência aceita:** a página recarrega sem avisar quando sai versão nova. O único
fluxo longo o bastante para incomodar é o assistente de importação, cujo passo de prévia
se perde. Aceitável na frequência de deploy atual.
**Alternativas consideradas:** manter o prompt e esperar o usuário aceitar; trava por RLS.

### 2026-08-19 — Importação fora do sistema de desbloqueio não depende da migration
**Decisão:** manter `import-transactions` em `ALWAYS_UNLOCKED` (`useGamification.ts:108-117`)
**além** da migration que apaga a linha de `unlock_requirements`.
**Por quê:** era o maior risco do merge — com o lançamento manual fora, um usuário novo que
não conseguisse chegar na importação ficaria sem **nenhuma** forma de registrar gasto, e
travaria em cascata os desbloqueios que dependem de contagem de despesas (`accounts`,
`chat`, `scheduled-exports`, `audit-logs`). Verificado que `useUnlockProgress` faz
short-circuit em `useGamification.ts:290` e retorna `isUnlocked: true` **antes** de
consultar o banco: o acesso não depende de a migration ter rodado. A migration
`20260819120000_importacao_sem_desbloqueio.sql` só alinha a tela de progresso.

### 2026-08-19 — Escopo do que fica depois da remoção
**Decisão:** despesas recorrentes, edição inline na prévia da importação e editar/excluir
despesa já importada **continuam**.
**Por quê:** todos os três inserem ou alteram `expenses` sem passar por um extrato, mas
nenhum é "digitar gasto do zero": recorrente é uma regra automatizada, a edição na prévia
corrige parsing errado (recusar isso tornaria a importação pior que digitar), e editar
despesa importada é correção de dado que já veio do extrato. A restrição é sobre a
**criação avulsa**, não sobre toda escrita em `expenses`.

### 2026-09-19 — Redesign "vidro" atrás de chave, virada em etapas
**Decisão:** o visual novo entrou em PRs pequenas atrás de `data-visual="vidro"`, e a
virada foi em duas etapas: primeiro o CI (E2E + Lighthouse) rodando com a chave ligada
(#32), depois o padrão de produção (#34), e só ~1 semana depois a limpeza (8c).
**Por quê:** virar o padrão é o único passo que muda a produção. O E2E completo e a
acessibilidade do Lighthouse nunca tinham rodado com o visual ligado, e o Lighthouse é o
único que mede o contraste real do vidro. A chave deixa `?visual=off` como saída sem
deploy; `VITE_VISUAL_DEFAULT=off` desliga para todos.
**Alternativas consideradas:** uma PR única de virada (mais simples, sem prova prévia).

### 2026-09-19 — Blocos-ponte de CSS em vez de editar ~26 arquivos
**Decisão:** sob a chave, classes de paleta de status, `bg-gradient-to-br`,
`.gradient-primary` e cinzas fixos são remapeados por regras em `src/index.css`, e um teste
falha se surgir classe de paleta sem regra.
**Por quê:** manter "sem a chave nada muda" nas PRs 1-7 sem tocar em dezenas de componentes
nem em classes que os E2E usam como seletor. É dívida deliberada, com data para sair (8c).

### 2026-09-19 — Markdown sem `remark-gfm`; bolha do chat sem blur
**Decisão:** o renderizador de markdown não interpreta tabela/riscado; o prompt do
assistente pede para não usá-los. A bolha do assistente usa a tinta do vidro **sem**
`backdrop-filter`.
**Por quê:** o bundle está perto do teto de 350 KB (~7 KB gzip do plugin); uma conversa
tem dezenas de bolhas e o fundo atrás é chapado, então o desfoque só custaria rolagem.
**Alternativas consideradas:** adicionar `remark-gfm` (escolha do usuário foi orientar o
modelo).

### 2026-12-04 — Limpeza do redesign (8c): sem chave, tokens nos componentes
**Decisão:** o visual "vidro" deixa de ter chave (`data-visual`, `?visual=off`,
`VITE_VISUAL_DEFAULT`); os tokens moram em `:root`/`.dark`. As classes de paleta
viraram tokens nos componentes e os blocos-ponte saíram. As regras `.glass*` e ganchos
levam `:root` na frente para manter a especificidade (0,2,0) que tinham sob a chave.
Fundos `bg-*-50/50` (linhas de duplicata/erro na prévia da importação) viraram `/10`
como os demais alertas: a ponte os pintava a 50% do token, forte demais para texto.
**Por quê:** o visual está no ar desde 19/09 sem nunca ter precisado de `?visual=off`;
manter dois temas custava CSS morto, um script no `<head>` e regras de ponte com
especificidade artificial.
**Alternativas consideradas:** manter a chave como seguro (descartada: o rollback agora
é reverter a PR).


### 2026-12-05 — Validação antes de receita; custo fixo só por gatilho
**Decisão:** os próximos 90 dias miram validação (30 convidados, 20 ativados, 40% voltam
a importar no ciclo seguinte), não receita. Plano pago de infraestrutura só entra quando
um gatilho dispara: Supabase Pro no início do beta com pessoas de fora, Vercel Pro na
véspera da primeira cobrança. Faturamento do Gemini entra já, com teto mensal.
**Por quê:** produção tinha 2 contas e 0 ativas em 30 dias. O custo de IA por pessoa
ativa fica perto de R$ 1,90/mês; o que pesa é o custo fixo (US$ 45/mês) que aparece no dia
em que se cobra. Gemini no plano gratuito permite ao Google usar o conteúdo enviado, o que
não cabe num app de finanças pessoais. Supabase Free pausa projeto com pouca atividade em 7 dias.
**Plano aprovado pelo Marco:** https://claude.ai/artifact/JsHefVzAyais7UauZ7yxhn

### 2026-12-05 — Medição própria, sem rastreador de terceiro
**Decisão:** métricas de produto e negócio saem de `get_business_metrics()` (só agregados,
só administrador) sobre as tabelas existentes; `product_events` só para o que elas não
mostram, sem conteúdo financeiro. Nada de Google Analytics ou similar (issue #52).
**Por quê:** app de finanças pessoais; a promessa do `docs/LGPD-IA.md` é minimizar o que sai.
