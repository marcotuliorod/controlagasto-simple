# Revisão de coerência e coesão (05/12/2026)

Análise do projeto inteiro (frontend, edge functions, serviço de IA, docs)
procurando duas coisas: **coerência** — a mesma regra de negócio dita do mesmo
jeito em todas as camadas, e o código fazendo o que a documentação promete — e
**coesão** — cada regra morando em um lugar só, com uma responsabilidade.

Performance, RLS e índices ficaram de fora (frente própria, PR #41), assim como
o redesenho visual (frente de UX).

## O que foi corrigido

Ordenado pelo impacto para o usuário.

| # | Problema | Onde estava | Correção |
|---|----------|-------------|----------|
| 1 | **Regras de importação duplicadas e divergentes.** O frontend tinha uma cópia mais completa (Inter, C6, "DOC recebido", "PIX transferido", tarifas de pacote…), testada, e **nunca executada**: o app só importava o tipo. A edge function rodava a versão pobre. Melhoria feita no frontend não chegava ao usuário. | `src/lib/bankPatterns.ts` × `process-import-file/index.ts` | Fonte única em `supabase/functions/_shared/transactionClassification.ts`, com os padrões das duas cópias e 13 testes Deno. O frontend guarda só o tipo. A function caiu de 1.070 para ~800 linhas. |
| 2 | **Todo gasto aparecia um dia antes.** `new Date("2026-03-01")` é meia-noite UTC, que no Brasil ainda é 28/02. | Dashboard, Relatórios, lista de gastos, painel da conta, export CSV/XLSX | `formatDateBR()` em `src/lib/formatters.ts` (mesma solução do PR #42); export usa `parseISO`. |
| 3 | **Dinheiro em formato americano.** "R$ 1234.56" no Dashboard, Relatórios, lista e recorrentes; painel da conta e telas de importação mostravam "1.234,56" sem o R$; simuladores e notificações com um terceiro jeito. Cinco formatadores diferentes. | ~20 telas | `formatBRL()` em `currencyUtils.ts`, usado em todas. `amountUtils.ts` (duplicata morta) removido. |
| 4 | **Ciclo de faturamento ignorado.** O CLAUDE.md manda usar o ciclo do usuário; o painel da conta e o alerta de variação por categoria usavam mês civil. Para quem fecha o ciclo no dia 10, o alerta contradizia os números da tela. | `AccountDashboard.tsx`, `check-category-variations` | Painel usa `useBillingCycle()`; a function usa `get_billing_period()` com "hoje" no fuso de São Paulo. Textos dizem "ciclo" em vez de "mês". |
| 5 | **Documentação de regra que não existe.** O CLAUDE.md dizia que gastos com `is_transfer=true` não contam no orçamento. Nada escreve nem lê essa coluna: a decisão acontece na importação. | `CLAUDE.md` | Seção reescrita descrevendo o fluxo real. |
| 6 | **Dois sistemas de toast** (Radix e Sonner) montados ao mesmo tempo, com visual diferente. | 4 arquivos usavam o Radix, 28 o Sonner | Tudo em Sonner; Radix toast e a dependência removidos. |
| 7 | **Tipos de conta com três listas.** Formulário e card conheciam 6 tipos; o painel da conta só 3 e mostrava "Outro" para cartão e investimento. | `AccountForm`, `AccountCard`, `AccountDashboard` | `src/lib/accountTypes.ts`. |
| 8 | **CORS copiado em 12 edge functions.** | todas | `_shared/cors.ts`. |
| 9 | **Lockfile morto.** `bun.lockb` desatualizado ao lado do `package-lock.json`; a Vercel instala com npm (confirmado no log do deploy). | raiz | Removido. |
| 10 | **Docs históricos misturados com os atuais** (prompts do Lovable, planos de sprint, "Expense Tracker", lançamento manual e OCR já removidos). | `docs/`, raiz | Movidos para `docs/archive/` com um README avisando que não descrevem o app atual. |

## O que ficou como recomendação

Não implementado nesta rodada porque muda comportamento em produção ou pede
decisão de produto.

1. **Autenticação das edge functions em 9 cópias com 3 comportamentos.** Umas
   lançam erro (vira 500 ou é traduzido depois), outras devolvem 401 em
   português, outras 401 em inglês ("Invalid token"). Um `_shared/auth.ts`
   com `requireUser(req)` padronizaria status e mensagem.
2. **`supabase-js` em quatro versões** nas functions (`@2`, `2.7.1`,
   `2.39.3`, `2.76.1`). Fixar uma só.
3. **`get_billing_period(p_user_id, …)` é `SECURITY DEFINER` e aceita qualquer
   usuário**: um usuário logado consegue ler o dia de ciclo de outro. Impacto
   baixo, mas fura o padrão de isolamento. Trocar o parâmetro por `auth.uid()`
   ou checar `p_user_id = auth.uid()`.
4. **Camada de dados sem fronteira.** Dashboard, Relatórios e lista de gastos
   consultam `expenses` direto na página, cada uma com seu filtro e seu
   cálculo de total. Um `useExpenses({ period })` concentraria a regra "o que
   entra no total".
5. **`process-import-file` ainda faz tudo**: parser CSV, OFX, datas e valores
   no mesmo arquivo do handler. Mover para `_shared/` com testes, como já foi
   feito com PDF e classificação.
6. **Colunas mortas** `is_transfer` e `transfer_pair_id`: remover via migration
   ou passar a preenchê-las.
7. **Formulários em dois padrões** (Zod só em `AccountProfile`, o resto com
   `useState`).
8. **Nome do produto**: pacote `entenda-seus-gastos`, app "Entenda seus
   Gastos", projeto "Educador Financeiro", repositório `controlagasto-simple`.
   Se a proposta é educar, vale decidir o nome e alinhar manifest, título e
   textos.
9. **Proposta × funcionalidades.** O núcleo educativo (chat, insights,
   educação, quiz, simuladores, saúde financeira) convive com telas de
   ferramenta administrativa (log de auditoria, exportações agendadas) que não
   ensinam nada e aumentam a superfície de manutenção. Avaliar se ficam.

## Deploy

As mudanças em edge functions só valem depois de
`supabase functions deploy`. Com mudança de comportamento:
`process-import-file` (padrões novos) e `check-category-variations` (ciclo).
As demais só trocaram a declaração de CORS pelo import.
