# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Essential Commands

### Development
```bash
npm run dev              # Start dev server (http://localhost:8080)
npm run build           # Production build with type checking
npm run build:dev       # Development build (for testing)
npm run preview         # Preview production build locally
npm run lint            # Run ESLint
```

### Testing
```bash
# Unit Tests (Vitest)
npm test                # Run tests in watch mode
npm run test -- --run   # Run tests once (CI mode)
npm run test:ui         # Open Vitest UI

# E2E Tests (Playwright)
npm run test:e2e        # Run all E2E tests (headless)
npm run test:e2e:headed # Run with browser visible
npm run test:e2e:ui     # Open Playwright UI
npm run test:e2e:debug  # Debug mode

# Run specific E2E test file
npx playwright test e2e/auth.spec.ts
```

### Bundle Analysis
```bash
ANALYZE=true npm run build  # Generate bundle size report at dist/stats.html
```

### Supabase CLI (if needed locally)
```bash
# Install: npm i supabase --save-dev
npx supabase start        # Start local Supabase
npx supabase db reset     # Reset local database
# Local (stack do `supabase start`):
npx supabase gen types typescript --local > src/integrations/supabase/types.ts
# Remoto: use o ref do SEU projeto, não deixe fixo aqui.
npx supabase gen types typescript --project-id <project-ref> > src/integrations/supabase/types.ts
```

## Architecture Overview

### Application Entry & Structure

**Entry Point:** `src/main.tsx` registers the PWA service worker and mounts the React app.

**Provider Hierarchy in `src/App.tsx`:**
```
QueryClientProvider (5min stale time, no window focus refetch)
  └─ ThemeProvider (dark mode via next-themes)
      └─ TooltipProvider
          └─ PWAInstallProvider
              └─ BrowserRouter
                  └─ Routes (lazy loaded)
```

**Route Guards:**
- Public routes: `/`, `/auth`, `/privacy`, `/terms`
- Onboarding: `/onboarding` (requires initial setup)
- Authenticated routes: All others (wrapped in `<AppLayout>`)

**Layout:** All authenticated pages use `<AppLayout>` which provides:
- `<AppSidebar>` (desktop navigation)
- `<BottomNav>` (mobile navigation)

**Escopo do produto (12/2026):** importação de extrato/fatura + IA educadora.
Plano aprovado: https://claude.ai/artifact/1fitzqoXyXRwpsjzFa8heg. Saíram quiz,
conteúdo, simuladores, gamificação, recorrentes, exportações agendadas,
auditoria (tela), push/alertas, busca global, filtros salvos, etiquetas, tempo
real e tema por horário. As rotas antigas estão em `src/routes/removedRoutes.ts`
e redirecionam para `/dashboard`. Não reintroduza nada disso sem pedido.

**Não existe lançamento manual de despesa.** Gastos entram exclusivamente pela
importação de extrato/fatura (`/import-transactions`). A rota `/add-expense`
sobrevive só como redirect para lá, por causa de link antigo e shell de PWA já
instalado. Ao criar tela ou CTA de "adicionar gasto", aponte para a importação —
o formulário manual, o FAB, o drawer rápido e o OCR de cupom foram removidos.

### Critical Architectural Patterns

#### 1. Billing Cycle System
**Unlike typical calendar month apps, this uses configurable billing cycles (1-28 day of month).**

- Users configure `billing_cycle_day` in their profile (default: 1)
- Hook: `useBillingCycle()` provides `getCurrentCycle()`, `getDateCycle(date)`, `getCycleRange(months)`
- All reports, budgets, and goals respect billing cycles via `get_billing_period()` RPC function
- Database function: `get_billing_period(user_id, reference_date)` returns `{start_date, end_date}`
- Edge functions: `_shared/billingPeriod.ts` (`billingPeriodFor`, `previousBillingPeriod`, `todayInSaoPaulo`) — mesma regra, sem ida ao banco. Nunca `new Date().getMonth()` numa function
- **When querying expenses by period, ALWAYS use billing cycle dates, not calendar months**

Example:
```typescript
const { getCurrentCycle } = useBillingCycle();
const { start, end } = getCurrentCycle();

// Correct: Query by billing cycle
supabase.from("expenses")
  .gte("date", start)
  .lt("date", end);

// Wrong: Don't use calendar months
// .gte("date", startOfMonth(new Date()))
```

#### 2. Supabase Integration Patterns

**Client Setup:** `src/integrations/supabase/client.ts`
- Auto-refresh tokens enabled
- Persistent sessions via localStorage
- Types imported from auto-generated `types.ts`

**Query Pattern (React Query):**
```typescript
// Read data
const { data } = useQuery({
  queryKey: ["expenses", filters],
  queryFn: async () => {
    const { data, error } = await supabase
      .from("expenses")
      .select("id, amount, date, categories(name)")
      .eq("user_id", userId)
      .order("date", { ascending: false });

    if (error) throw error;
    return data;
  }
});

// Write data (mutation)
const mutation = useMutation({
  mutationFn: async (expense) => {
    const { error } = await supabase.from("expenses").insert(expense);
    if (error) throw error;
  },
  onSuccess: () => {
    queryClient.invalidateQueries({ queryKey: ["expenses"] });
    toast.success("Gasto salvo"); // import { toast } from "sonner"
  }
});
```

**Sem tempo real:** o dado só muda quando a pessoa importa ou edita. Depois
da mutação, invalide as queries do React Query; não abra canal de WebSocket.

#### 3. Form Handling

**Stack:** React Hook Form + Zod validation — onde existe schema. Nem todo
formulário do app segue isso: `EditExpense.tsx` usa
`useState` + `required` nativo do HTML. Ao mexer num deles, confira antes o que
o arquivo realmente usa.

**Pattern:**
1. Define schema in `src/schemas/*.ts`
2. Use `@hookform/resolvers/zod` for validation
3. Handle currency formatting with `src/lib/currencyUtils.ts`

Exemplo real, de `src/pages/AccountProfile.tsx` (único consumidor de Zod hoje):
```typescript
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { profileFormSchema, type ProfileFormData } from "@/schemas/profileSchema";

const profileForm = useForm<ProfileFormData>({
  resolver: zodResolver(profileFormSchema),
  defaultValues: { name: "" },
});

const onSubmit = profileForm.handleSubmit(async (values) => {
  // values are type-safe and validated
});
```

**Formatação (um helper por coisa, sem variações locais):**
- Valor na tela: `formatBRL(v)` → `R$ 1.234,56`. Nunca `toFixed(2)`,
  `toLocaleString` ou `Intl.NumberFormat` direto na página.
- Valor em campo de formulário: `formatCurrencyBR(v)` (sem símbolo) e
  `parseCurrencyBR(texto)` na volta. Todos em `src/lib/currencyUtils.ts`.
- Data de coluna `DATE` na tela: `formatDateBR(d)` de `src/lib/formatters.ts`.
  Nunca `new Date("2026-03-01")` para exibir — vira meia-noite UTC, que no
  Brasil é o dia anterior.
- Tipo de conta: `ACCOUNT_TYPE_LABELS` / `accountTypeLabel()` de
  `src/lib/accountTypes.ts`.
- Feedback ao usuário: `toast` do `sonner`. O toast do Radix foi removido.
- Texto visível (tela, botão, toast, vazio, erro, prompt da educadora): siga
  `docs/guia-de-linguagem.md`. `src/lib/copyGuide.guard.test.ts` barra toast
  com "com sucesso", exclamação, emoji ou só "Erro".

#### 4. Edge Functions

**Location:** `supabase/functions/*/index.ts`

**Available Functions:**
- `chat-assistant` - AI financial advice (conversa + persistência em `chat_messages`)
- `process-import-file` - Bank statement import (CSV/OFX determinístico; PDF em camadas)
- `generate-insights` - AI-powered spending analysis
- `delete-account` - Full user data purge

As exportações (`export-data`, `export-pdf`) saíram no PR do Raio-X.

**Calling Edge Functions:**
```typescript
// process-import-file recebe multipart/form-data com o arquivo cru
// (file, fileType, mapping opcional); teto de tamanho no cliente e na function.
const form = new FormData();
form.append("file", file);
form.append("fileType", "csv");
const { data, error } = await supabase.functions.invoke("process-import-file", { body: form });
```

**CORS:** importe `corsHeaders` de `../_shared/cors.ts`; não declare cópia local.

**Auth Pattern in Edge Functions:**
```typescript
const authHeader = req.headers.get('Authorization');
if (!authHeader?.startsWith('Bearer ')) {
  return new Response(JSON.stringify({ error: 'Não autorizado' }), {
    status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}
const token = authHeader.replace('Bearer ', '');
const { data: { user }, error } = await supabaseClient.auth.getUser(token);
if (error || !user) {
  return new Response(JSON.stringify({ error: 'Token inválido' }), {
    status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}
```
**Do this before any paid/expensive work** (AI API calls, etc.). O bug histórico que motivou a regra: `process-receipt` só checava se o header era não-vazio e nunca olhava `error`/`!user`, deixando chamador sem autenticação queimar crédito de OCR. Aquela função não existe mais, mas a regra vale para toda function que chame IA — hoje `process-import-file`, `chat-assistant` e `generate-insights`.

**Não há function disparada por cron** desde a redução de escopo (12/2026).
Toda function exige o JWT do usuário.

#### 5. AI Service (`services/ai`)

Camada de IA **provider-agnostic**, num serviço Node/TS separado. Nenhum código
do app fala com fornecedor de IA diretamente.

```
services/ai/src/
  domain/      # capacidades; conhecem só a interface LLMProvider
  providers/   # adapters concretos — toda diferença entre fornecedores mora aqui
  prompts/     # prompts versionados
  shared/      # timeout, retry, taxonomia de erro, redação de PII
  config.ts    # ÚNICO lugar que escolhe o adapter (AI_PROVIDER)
```

Regra: nada em `domain/` importa de `providers/` além de `providers/types.ts`.

**Ao mexer em IA:**
- Adicionar fornecedor = novo arquivo em `providers/` + caso em `config.ts`.
  Não toque em `domain/`.
- Prompts ficam em `prompts/`, não embutidos no código de transporte.
- Erro de fornecedor vira `AIError`; só `publicMessage` pode chegar ao usuário
  (nunca cite fornecedor, cota ou billing).
- Teste com `providers/fake.ts` — o domínio inteiro roda sem rede e sem chave.
- **Prefira determinístico.** O import de extrato lê o PDF localmente e só
  chama IA se a regra não reconhecer o layout
  (`supabase/functions/_shared/statementParser.ts`).

Edge functions chamam o serviço via `supabase/functions/_shared/aiService.ts`,
repassando o JWT do usuário. Requer o secret `AI_SERVICE_URL`.

Ver `services/ai/README.md` e `docs/LGPD-IA.md`.

#### 6. Testing Patterns

**Unit Tests:** Place tests next to source files with `.test.ts` suffix
- Test utilities: `src/lib/*.test.ts`
- Test hooks: `src/hooks/*.test.ts`
- Use `describe`, `it`/`test`, `expect` from Vitest
- Mock Supabase with `vi.mock()`

**E2E Tests:** Place in `/e2e/*.spec.ts`
- Use Page Object Model pattern
- Shared utilities in `e2e/fixtures/test-data.ts`
- Always call `waitForPageLoad(page)` after navigation
- Use `page.getByRole()` for accessibility-first selectors
- Timeout: 15s for navigation assertions

**E2E Test Suites:**
1. Authentication flow (`auth.spec.ts`)
2. Gastos: listar, editar e excluir (`expense-crud.spec.ts`) — criação saiu com o lançamento manual
3. AI insights (`insights.spec.ts`)
4. Importação de extrato (`import-transactions.spec.ts`) — a única entrada de gasto;
   inclui extrato + fatura do mesmo mês sem duplicar o cartão e categoria
   corrigida valendo na importação seguinte (issue #97)
5. Isolamento das funções RPC (`rpc-isolation.spec.ts`)
6. Usabilidade (`usability.spec.ts`) — inclui o Raio-X a 360x780 com R$ 12.345,67
7. Raio-X por ciclo (`raio-x-ciclo.spec.ts`) — dia 1 e dia 10: o gasto do Raio-X
   bate com a lista do mesmo ciclo, e abre no ciclo da última importação

Fora da lista: `auth.setup.ts` não é suíte, é o projeto `setup` do
`playwright.config.ts` — cria a conta e grava o `storageState` que todas as
outras usam. Todo projeto de browser depende dele.

**Cobertura da importação:** `import-transactions.spec.ts` cobre o caminho
determinístico — CSV → prévia → confirmar → a despesa aparece em `/expenses` —
e a recusa de formato não suportado. **PDF fica de fora**: o layout
desconhecido cai na IA, e o teste precisaria de `AI_SERVICE_URL` no ar. Ao
mexer em `components/import/*` ou no `statementParser.ts`, o caminho de PDF
continua sem rede de proteção E2E.

### Data Model Key Points

**Multi-Account Support:**
- Users can have multiple `accounts` (Wallet, Bank, Credit Card, etc.)
- Expenses are linked to accounts via `account_id`
- O painel por conta (`/accounts/:accountId`) saiu no PR do Raio-X; a rota
  redireciona para `/accounts`.

**O que cada linha importada vira:**
- A decisão acontece **na importação**, não depois: `process-import-file`
  classifica cada linha (`expense`, `income`, `yield`, `investment`,
  `redemption`, `refund`, `transfer`, `card_payment`, `government`, `ignore`),
  conforme o parecer financeiro https://claude.ai/artifact/KVDYUvsTeGKpNyYJ5nPVYr.
  - `expense` (e as transferências que o usuário confirmar no
    `TransferReviewDialog`) → `expenses`, com `installment_number/total`
    quando a descrição traz a parcela. Aposta é gasto mesmo por Pix.
  - `income`, `yield` (rendimento), `investment` (aporte: caixinha, RDB,
    CDB), `redemption` (resgate: nem renda nem gasto) e `refund` (estorno ou
    prêmio de aposta, abate o gasto) → `money_movements` com o mesmo `kind`
    (aba "Entradas").
  - `card_payment` (pagamento de fatura) não é gravado: os gastos já vêm
    item a item da fatura. O resto também fica de fora.
  - Regra única de seleção: `src/lib/importSelection.ts`.
- Regras de banco, padrões e categorias moram **só** em
  `supabase/functions/_shared/transactionClassification.ts`; leitura de
  CSV/OFX e parcela em `_shared/importParsers.ts` (testes Deno ao lado).
  `src/lib/bankPatterns.ts` guarda apenas o tipo `TransactionClassification`.
- **Categoria aprendida:** trocar a categoria na revisão da importação ou em
  Editar despesa grava `merchant_rules` (estabelecimento normalizado →
  categoria). A próxima importação usa a regra antes do histórico e das
  palavras-chave.
- **Conta:** o seletor da importação começa em "Pelo banco do arquivo"; a
  conta com o nome do banco detectado é usada ou criada na hora.
- **Resumo do ciclo (Raio-X):** `get_cycle_summary(p_reference_date,
  p_account_id)` (SECURITY INVOKER; o app manda os dois, nulos quando não há — a versão
  antiga de um parâmetro sai no PR 6) devolve gasto (menos estornos), entradas, aportes,
  sobra, parcelas a vencer, parcelas dos próximos 3 ciclos, renda média de 3
  ciclos, sinais de fatura ausente e gasto por categoria numa ida só. O que a
  tela mostra ou esconde (sobra só com renda, comprometimento, aviso de
  fatura) está em `src/lib/cycleSummary.ts`. Sem data, abre no ciclo da
  transação mais recente da última importação (issue #124); ciclo e conta
  ficam na URL do Raio-X (`?ciclo=&conta=`) e o link "Ver os gastos do ciclo"
  leva `?de=&ate=&conta=` para a lista.
- **Estorno na fatura:** crédito que não é pagamento vira estorno
  (`markRefunds` em `src/lib/importSelection.ts`): casado com a compra do
  mesmo arquivo, os dois se anulam; avulso, grava `refund`.
- As colunas `is_transfer` e `transfer_pair_id` existem no schema mas **nada
  as escreve nem lê**; não filtre por elas achando que estão preenchidas.

**Category Goals:** tabela `category_goals` sem uso desde o PR do Raio-X; sai
na limpeza do banco. Os alertas de meta saíram.

**Audit Logs:** os triggers ainda gravam em `audit_logs`, mas não há tela.
Triggers e tabela saem na limpeza do banco.

**Financial Health Score:** a tela saiu no PR do Raio-X. A função
`calculate_financial_health_score()` e a tabela `financial_health_scores`
saem na limpeza do banco; nada no app as chama.

### Environment Variables

**Required `.env` variables:**
```bash
# As duas únicas lidas por src/ (import.meta.env).
VITE_SUPABASE_URL=<url do projeto ou http://127.0.0.1:54321 em local>
VITE_SUPABASE_PUBLISHABLE_KEY=<publishable/anon key>
```

Não fixe o ref de um projeto específico aqui: o app deve funcionar apontando
para qualquer instância (self-host, local, gerenciado).

**Note:** `npx supabase start` imprime esses valores para desenvolvimento local
(ver `.env.example`). `src/integrations/supabase/client.ts` falha no boot com
mensagem explícita se alguma faltar.

**Edge Functions** usam secrets próprios (`supabase secrets set`), não o `.env`
do frontend: `SUPABASE_SERVICE_ROLE_KEY` e `AI_SERVICE_URL`
(endereço do serviço em `services/ai`).

### Path Aliases

Import paths use `@/` alias:
```typescript
import { Button } from "@/components/ui/button";
import { formatBRL } from "@/lib/currencyUtils";
import { useGoals } from "@/hooks/useGoals";
```

Configured in `tsconfig.json` and `vite.config.ts`.

### PWA & Offline Support

**Service Worker:** `public/sw.js`
- Uses Workbox for caching strategies (só assets, imagens e navegação)
- **Nunca cacheie resposta do Supabase** (`/rest/`, `/storage/`, `/functions/`):
  é dado financeiro de uma conta e ficaria no aparelho após o logout. No
  `SIGNED_OUT`, `src/lib/privateDataCleanup.ts` limpa o React Query e o Cache
  Storage
- 5MB max cache size
- Includes offline fallback page
- Auto-update prompts configured in `main.tsx`

**Install Detection:**
- Hook: `usePWAInstall()` from `src/providers/PWAInstallProvider.tsx`
- Shows install prompt via `<InstallPWA>` component

**Push:** removido. O service worker só faz precache e cache de navegação.

### Performance Considerations

**Virtualization:**
- Large expense lists use `@tanstack/react-virtual` in `ExpensesVirtualized.tsx`
- Renders only visible rows for 1000+ items

**Code Splitting:**
- All pages lazy loaded via `React.lazy()`
- Suspense boundaries with loading states

**Query Optimization:**
- Select only needed fields: `.select("id, amount, date")`
- Use indexes (check `supabase/migrations/` for index definitions)
- Paginate with `.range(start, end)` for large datasets

**Bundle Size:**
- Teto no CI (`npm run check:bundle`, `scripts/bundle-budget.json`): JS
  inicial ≤ 100 KB gzip, cada tela (com o layout) ≤ 220 KB. Ver
  `docs/perf/README.md`.
- O JS inicial não importa o cliente Supabase: guardas, tema do perfil e
  listener de logout carregam sob demanda. Não importe `supabase` em
  `App.tsx` nem em nada que ele importe de forma estática.
- Monitor with `ANALYZE=true npm run build`

### Common Development Tasks

#### Adding a New Page
1. Create page in `src/pages/NewPage.tsx`
2. Add route in `src/App.tsx` routes array
3. Add navigation link in `src/components/AppSidebar.tsx` and `src/components/BottomNav.tsx`
4. Create E2E test in `e2e/new-page.spec.ts`

#### Adding a New Database Table
1. Create migration: Write SQL in `supabase/migrations/YYYYMMDDHHMMSS_table_name.sql`
2. Define RLS policies in migration
3. Update types: Run `npx supabase gen types typescript` or modify `src/integrations/supabase/types.ts`
4. Create hooks in `src/hooks/useTableName.ts` for CRUD operations

#### Adding an Edge Function
1. Create function directory: `supabase/functions/function-name/`
2. Write handler in `index.ts` with CORS + auth verification
3. Deploy via Supabase CLI (`npx supabase functions deploy <nome>`)
4. Declare `verify_jwt` em `supabase/config.toml`
5. Add to list above for documentation

**Chamadas de IA** não vão direto a fornecedor nenhum: use
`../_shared/aiService.ts`, que fala com o serviço em `services/ai`. Ver
"AI Service" abaixo.

#### Working with Billing Cycles
- Always use `useBillingCycle()` hook for date ranges
- Test with different `billing_cycle_day` values (1-28)
- Verify reports show correct cycle boundaries
- Check database function `get_billing_period()` for edge cases

### Security Notes

**Row Level Security (RLS):**
- All tables have RLS policies enabled
- Policies check `auth.uid() = user_id`
- Never disable RLS in production
- RLS não cobre função `SECURITY DEFINER`. Toda função assim usa `auth.uid()`
  por dentro ou chama `assert_self_or_service(p_user_id)`, e a migration que a
  cria traz `REVOKE EXECUTE ... FROM PUBLIC, anon` (o default do projeto
  concede a `anon`). `e2e/rpc-isolation.spec.ts` cobre as existentes
- Test with different users to verify isolation

**Sensitive Data:**
- Never commit `.env` to git (already in `.gitignore`)
- O bucket privado `receipts` continua existindo e ainda é purgado por
  `delete-account`, mas nada mais escreve nele: guarda só cupons de antes da
  remoção do OCR. `getSignedReceiptUrl()` saiu junto — para expor um arquivo
  privado novo, gere signed URL curta no ponto de uso

**Input Validation:**
- Client-side: Zod schemas
- Server-side: PostgreSQL constraints + triggers
- Edge functions: Additional validation layer

### TypeScript Configuration

**Important:** This project uses **non-strict TypeScript** for flexibility:
- `noImplicitAny: false`
- `strictNullChecks: false`
- `skipLibCheck: true`

Type safety is enforced at runtime via Zod schemas instead of compile-time strict checks.

### Troubleshooting

**Currency parsing errors:**
- Brazilian format: R$ 1.234,56 (dot=thousands, comma=decimal)
- Always use `parseCurrencyBR()` before saving to database
- Database stores as numeric, not strings

**Billing cycle confusion:**
- Cycle day is 1-28 (not 1-31) to avoid month-end issues
- Cycles span across calendar months (e.g., day 25 to next month day 24)
- Use `get_billing_period()` RPC for server-side calculations

**E2E test flakiness:**
- Increase timeouts for navigation: `{ timeout: 15000 }`
- Always wait for page load with `waitForPageLoad(page)`
- Use `waitForSelector()` for dynamic content

**Build failures:**
- Run `npm run lint` first to catch ESLint errors
- Check for TypeScript errors with `tsc --noEmit`
- Clear build cache: `rm -rf dist node_modules/.vite`

### Related Documentation

For deeper dives into specific features, see:
- [Billing Cycle Feature](docs/billing-cycle.md)
- [Testing Guide](docs/testing.md)
- [PWA Setup](docs/pwa-setup.md)
- [Architecture](docs/architecture.md)
- [ADRs](docs/adr/README.md) - decisões de arquitetura em vigor; leia antes de mudar o que elas cobrem
- [Orçamentos de performance](docs/perf/README.md) - limites de bundle, Web Vitals e latência
- [Design System](docs/design-system.md) - padrão iOS: tokens, componentes `src/components/ios`, regras do vidro
- [Segurança](docs/seguranca.md) - controles em vigor, rotina semanal/mensal e achados aceitos
- [E-mails](docs/emails.md) - templates de autenticação em pt-BR, SMTP do Resend e como aplicar em produção
- [Guia de linguagem](docs/guia-de-linguagem.md) - voz, padrões de toast/erro/vazio, glossário e limites da educadora
- [Task Criticality Policy](docs/WORKFLOW.md) - how to scope effort/review by task risk
- [Revisão de coerência e coesão](docs/revisao-coerencia-coesao.md) - o que foi unificado em 12/2026 e o que ficou pendente
- [Project State](docs/STATE.md) / [Decision Context](docs/CONTEXT.md) - update at the end of a session
