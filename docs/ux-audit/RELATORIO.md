# Auditoria de UX/UI e usabilidade E2E — dezembro/2026

**Escopo:** todos os fluxos autenticados (17 rotas) e os públicos (landing, login,
cadastro, onboarding), em desktop (1440×900) e celular (iPhone 12, 390×844),
nos temas claro e escuro, e no fuso `America/Sao_Paulo`.

**Como foi testado:** app local (`vite`) contra um Supabase local com as
migrations do repo; usuário criado pela UI, ~90 despesas semeadas em 3 meses.
Playwright dirigindo os fluxos, axe-core (WCAG 2.0/2.1/2.2 A e AA) em cada
página, checagem de estouro horizontal, alvos de toque < 24px, console e tempo
de carga. As edge functions não sobem neste ambiente (a rede bloqueia
`esm.sh`/`deno.land`), então importação, insights e chat foram avaliados com
respostas simuladas ou só pela UI; o CI cobre esses caminhos de verdade.

**Fora de escopo:** performance (há uma frente separada para isso).

Severidade: **Crítica** = dado errado ou função inacessível; **Alta** = engana
ou trava o usuário com frequência; **Média** = atrito ou barreira de
acessibilidade; **Baixa** = polimento.

---

## Resumo

| # | Achado | Severidade | Status |
|---|--------|-----------|--------|
| 1 | Datas exibidas com **um dia a menos** no Brasil (UTC × local) | Crítica | ✅ Corrigido |
| 2 | Dashboard mostra **meta R$ 0,00** e "ultrapassou" para quem tem ciclo personalizado | Crítica | ✅ Corrigido |
| 3 | Relatório abre no **mês civil**, não no ciclo, e com data "de amanhã" após as 21h | Alta | ✅ Corrigido |
| 4 | Valores em **formato americano** (`R$ 5000.00`) no dashboard, despesas, relatórios e recorrentes | Alta | ✅ Corrigido |
| 5 | Botões **JSON/PDF fora da tela** no celular (Relatórios) | Alta | ✅ Corrigido |
| 6 | Mensagem **comemora estouro da meta** ("Você atingiu sua meta mensal! 🎉" com ❌ e 163%) | Alta | ✅ Corrigido |
| 7 | Importação sugere a conta **"Dinheiro"** como destino de extrato/fatura | Alta | ✅ Corrigido |
| 8 | Erro de login **em inglês** ("Invalid login credentials") | Média | ✅ Corrigido |
| 9 | Forma de pagamento crua na lista (`credit_card`, `debit_card`) | Média | ✅ Corrigido |
| 10 | Botões só de ícone **sem nome acessível** (contas, chat, voltar, recalcular, auditoria, e-mail) | Média (WCAG 4.1.2) | ✅ Corrigido |
| 11 | Barras de progresso sem nome (WCAG 4.1.2) e anel de meta sem alternativa | Média | ✅ Corrigido |
| 12 | Interruptores de notificação sem rótulo associado | Média | ✅ Corrigido |
| 13 | Dois `<h1>` por página (cabeçalho mobile + título) | Média | ✅ Corrigido |
| 14 | Contraste 1,1:1 no "Ticket Médio" no tema escuro (WCAG 1.4.3) | Média | ✅ Corrigido |
| 15 | Anel de progresso **cortado** na borda do card no celular | Média | ✅ Corrigido |
| 16 | Auditoria mostra ações em inglês (`CREATE/UPDATE/DELETE`) | Baixa | ✅ Corrigido |
| 17 | Card "Instalar App (iOS)" abre sozinho por cima do conteúdo e da navegação inferior | Média | Recomendação |
| 18 | Dicas de primeira visita e o card do PWA se sobrepõem | Média | Recomendação |
| 19 | Usuário novo vê **"Precisa Melhorar" 0/100** e **"Insights Indisponíveis"** (cara de erro) | Média | Recomendação |
| 20 | Cadastro cria "Dinheiro" e "Conta Corrente" além da conta do onboarding | Média | Recomendação |
| 21 | Modal de gamificação bloqueia o app logo após o cadastro | Média | Recomendação |
| 22 | Validação do onboarding usa a bolha nativa do navegador | Baixa | Recomendação |
| 23 | Tema muda por horário e ignora a preferência do sistema operacional | Baixa | Recomendação |
| 24 | Linha da lista de despesas apertada no celular (valor quebra em 2 linhas) | Baixa | Recomendação |
| 25 | Textos mistos: "Audit Logs", "Entenda Gastos" × "Entenda seus Gastos" | Baixa | Recomendação |
| 26 | Exclusões de despesa e conta: confirmar que todas usam diálogo do app, não `window.confirm` | Baixa | Recomendação |

---

## Achados detalhados

### 1. Datas com um dia a menos no Brasil — Crítica (Heurística: correspondência com o mundo real)

`new Date("2026-12-05")` é lido como meia-noite **UTC**; em UTC-3 vira 04/12 às 21h.
O cabeçalho do dashboard mostrava o ciclo "04/11/2026 – 03/12/2026" quando o
ciclo real era 05/11 – 04/12, e a lista de despesas, o dashboard, os relatórios
e o painel da conta mostravam todo gasto um dia antes. Como o CI roda em UTC,
nenhum teste via.

![Dashboard no fuso de São Paulo](01-dashboard-fuso-meta.jpg)

**Correção:** `src/lib/formatters.ts` (`parseDateOnly`, `formatDateBR`,
`todayISO`), aplicado em Dashboard, Despesas, Relatórios e AccountDashboard.

### 2. Meta zerada e mensagens contraditórias — Crítica

A meta é gravada por mês (`monthly_goals.month`) e o dashboard busca pelo rótulo
do **ciclo**. Quem tem ciclo no dia 5 passa os dias 1–4 no ciclo do mês
anterior, que não tem meta: o card mostrava `R$ 8167.54 / R$ 0.00`,
"Você ultrapassou sua meta" e, ao lado, "✅ Ótimo começo! Você está no controle"
com 0%. Mesma imagem do item 1.

**Correção:** fallback para `profiles.monthly_goal` (o valor informado no
onboarding); sem meta nenhuma, o card mostra "Você ainda não definiu uma meta
para este ciclo. Definir meta" em vez de mensagens de progresso.

### 3. Relatório fora do ciclo — Alta

O app inteiro conta por ciclo, mas o relatório abria no dia 1 do mês, então o
total divergia do dashboard. E `toISOString()` fazia a data final virar
"amanhã" depois das 21h. O botão "Ciclo Atual" ainda preenchia a data final com
um dia futuro, acima do `max` do próprio campo.

**Correção:** período inicial = ciclo atual; datas em fuso local; data final
limitada a hoje.

### 4. Moeda em formato americano — Alta (Consistência e padrões)

`R$ {valor.toFixed(2)}` em 12 lugares: `R$ 5000.00`, `R$ 181.32`. Para um
brasileiro, "5000.00" se lê como cinco mil pontos, e o próprio app usa `1.234,56`
em outras telas.

**Correção:** `formatBRL()` em `currencyUtils.ts` e troca em Dashboard,
Despesas, Relatórios (inclusive tooltips dos gráficos) e Recorrentes.

### 5. Exportação inalcançável no celular — Alta

Os quatro botões de exportação ficavam numa linha sem quebra ao lado do título.
Como o `<main>` tem `overflow-x-hidden`, JSON e PDF sumiam da tela sem barra de
rolagem.

![Relatórios no celular, antes](02-relatorio-mobile-botoes-cortados.jpg)

**Correção:** `flex-wrap` no cabeçalho e nos botões; título menor no celular.

### 6. Estouro da meta comemorado — Alta (Prevenção de erros / clareza)

A meta é um **limite** de gasto, mas `getContextualMessage` dizia
"Você atingiu sua meta mensal! 🎉" acima de 100%, ao lado de ❌ e do valor em
vermelho. **Correção:** "Você passou do limite deste ciclo. Veja onde dá para
cortar."

### 7. Conta de destino errada na importação — Alta (Prevenção de erros)

O cadastro cria "Dinheiro" e "Conta Corrente" automaticamente, e a importação
selecionava `accounts[0]` — a carteira "Dinheiro". Um extrato Nubank ia para
"Dinheiro" se a pessoa não reparasse.

![Importação com Dinheiro pré-selecionado](05-importar-conta-dinheiro.jpg)

**Correção:** lembra a última conta usada; sem histórico, escolhe a conta mais
recente que não é carteira (a do onboarding). O rótulo agora está ligado ao
seletor (`htmlFor`).

### 8. Erro de login em inglês — Média (Ajudar a reconhecer e recuperar erros)

O toast repetia o texto cru do Supabase Auth. **Correção:**
`getAuthErrorMessage()` traduz credenciais inválidas, e-mail não confirmado,
e-mail já cadastrado, senha curta, e-mail inválido, limite de tentativas e falta
de rede; inglês desconhecido vira mensagem genérica em português.

### 9–16. Acessibilidade e consistência — Média/Baixa

- **Nomes acessíveis:** editar/excluir conta, enviar mensagem no chat (e rótulo
  do campo), voltar (importação e edição), recalcular score, ver detalhes na
  auditoria, alterar e-mail no perfil.
- **Progresso:** `Progress` ganhou nome padrão e `aria-valuetext`; cada uso
  relevante tem nome próprio ("Orçamento: 12 de 40", "Passo 2 de 3"…). O anel
  da meta virou `role="img"` com "Meta do ciclo: 66% usada".
- **Interruptores** de notificação ligados aos rótulos por `id`.
- **Um `<h1>` por página:** o nome do app no cabeçalho mobile deixou de ser h1.
- **Contraste:** "Ticket Médio" usava `text-secondary` (cor de fundo) — 1,1:1
  no escuro; agora `text-foreground`.
- **Anel cortado no celular:** cabeçalho do dashboard com `flex-wrap`/`min-w-0`.

![Dashboard no celular, antes](03-dashboard-mobile-anel-e-pwa.jpg)

- **Forma de pagamento** e **ações da auditoria** traduzidas.

### Depois das correções (celular, fuso de São Paulo)

![Depois](08-depois-das-correcoes.jpg)

---

## Recomendações não implementadas (próximos passos)

17. **Card "Instalar App (iOS)"** aparece em toda primeira visita, no meio da
    tela, cobrindo conteúdo e a barra inferior. Sugestão: mostrar só depois de
    uma ação de valor (ex.: primeira importação concluída) e como faixa
    discreta, não sobreposição.
18. **Sobreposição de dicas:** `FirstVisitTip` e o card do PWA aparecem juntos
    (ver imagem 02). Sugestão: fila única de dicas, uma por vez.
19. **Primeira impressão de usuário novo:** score "0/100 Precisa Melhorar" em
    vermelho e um card "Insights Indisponíveis" com aparência de erro antes de
    existir qualquer dado. Sugestão: estado vazio orientado ("Importe seu
    primeiro extrato para calcular seu score") e esconder o card de insights
    até haver despesas.
    ![Dashboard de usuário novo](07-dashboard-usuario-novo.jpg)
20. **Contas duplicadas no cadastro:** o trigger cria "Dinheiro" e "Conta
    Corrente" e o onboarding pede mais uma. Sugestão: o trigger deixa de criar
    contas e o onboarding cria a única conta (exige migration — mudança de
    dados, por isso não entrou aqui).
21. **Modal de gamificação** logo após o cadastro, com "Pular (Desbloquear
    Tudo)" como saída principal; o desbloqueio progressivo esconde funções.
    Vale revisar se o bloqueio ajuda ou atrapalha o primeiro uso.
22. **Onboarding:** validação vazia usa a bolha nativa do navegador (em inglês
    em navegadores em inglês). Sugestão: mensagem inline em português, como no
    perfil (Zod).
    ![Onboarding](06-onboarding-validacao.jpg)
23. **Tema por horário** sobrescreve a preferência do sistema operacional e
    troca o visual entre login (claro) e app (escuro). Sugestão: padrão =
    sistema; horário como opção.
24. **Lista de despesas no celular:** valor, data e forma de pagamento disputam
    a mesma linha; o valor quebra em duas linhas.
    ![Despesas no celular](04-despesas-mobile.jpg)
    Sugestão: valor na linha do nome e metadados embaixo, ações num menu "⋯".
25. **Textos:** "Audit Logs" (menu e título) em inglês; marca alterna entre
    "Entenda Gastos" e "Entenda seus Gastos".
26. **Confirmações destrutivas:** padronizar em `AlertDialog` do app.

---

## Testes adicionados

- `e2e/usability.spec.ts` (chromium e Mobile Chrome): moeda em pt-BR no
  dashboard e na lista; forma de pagamento sem código cru; relatório abrindo no
  ciclo; botões de exportação dentro da tela no celular; todo botão com nome
  acessível e um único h1 em 6 páginas; erro de login em português.
- `src/lib/formatters.test.ts`: datas sem deslocamento de fuso, `todayISO`,
  `formatBRL`, formas de pagamento e tradução de erros de autenticação.
- `e2e/reports-cycle.spec.ts`: ajustado ao novo padrão (página já abre no ciclo).
