# Segurança: controles e rotina de manutenção

Dono: gestão de segurança do projeto (tarefa "Cuidar da segurança do projeto").
Última avaliação completa: 05/12/2026.

## Superfície

| Camada | Onde | Quem pode chamar |
|---|---|---|
| Frontend (SPA/PWA) | Vercel, `controlagasto-simple.vercel.app` | público |
| Banco + Auth | Supabase gerenciado | anon key no browser; RLS por usuário |
| Edge functions | Supabase | todas com `verify_jwt = true` + `getUser()` |
| Serviço de IA | VPS, atrás do Traefik (TLS) | JWT de usuário logado |
| Repositório | GitHub, **público** | qualquer um lê; nada de segredo no código |

## Controles em vigor

**Banco**
- RLS ligado em todas as tabelas de `public`; políticas por `auth.uid()`.
- Funções `SECURITY DEFINER`: `search_path` fixo, `REVOKE ... FROM PUBLIC, anon`,
  e `auth.uid()` ou `assert_self_or_service()` por dentro (PR 45).
  `e2e/rpc-isolation.spec.ts` cobre.

**Edge functions e serviço de IA**
- JWT validado antes de qualquer trabalho pago.
- Serviço de IA aceita só `role = authenticated`, limita chamadas por usuário
  (429), limita o corpo (413) e o tamanho de cada campo.
- PII (CPF, conta, cartão, e-mail, telefone) redigida antes de sair para o
  modelo (`services/ai/src/shared/redaction.ts`, ver `docs/LGPD-IA.md`).

**Frontend**
- `vercel.json`: CSP (`script-src 'self'`, `connect-src` só Supabase,
  `frame-ancestors 'none'`), HSTS, `nosniff`, `Referrer-Policy`,
  `Permissions-Policy`, COOP. A CSP também impede que texto vindo da IA
  carregue imagem de outro domínio (vetor de exfiltração por prompt injection).
- O service worker não guarda resposta do Supabase; no logout o React Query e o
  Cache Storage são limpos (`src/lib/privateDataCleanup.ts`).
- Sessão em `localStorage` (padrão do supabase-js): a CSP é a defesa contra XSS.

**Dependências**
- Dependabot semanal (`.github/dependabot.yml`), raiz e `services/ai`, só
  minor/patch; major entra por decisão, em PR próprio.
- Job "Dependency Audit" no CI: `npm audit --omit=dev --audit-level=high` na
  raiz e em `services/ai` barra o PR.
- Plugins de build (vite, vite-plugin-pwa, workbox-build) ficam em
  devDependencies: o alerta deles (ex.: glob, serialize-javascript dentro do
  workbox-build) não vai para o navegador.
- Se `npm audit fix` falhar com "reading 'edgesOut'" (bug do npm 10 com este
  lockfile), use `npx npm@11 audit fix` e confira com `npm ci` no npm 10.

Ao trocar o Supabase de domínio (self-host, domínio próprio), atualize o
`connect-src` da CSP em `vercel.json`, ou o app para de falar com a API.

**GitHub** (desde 05/12): secret scanning, push protection, Dependabot alerts
e security updates ligados; `main` protegida (4 checks obrigatórios, sem force
push nem exclusão).

## Rotina

**Semanal (segunda)**
1. Advisors de segurança e performance do Supabase: nada novo além do aceito
   abaixo.
2. `npm audit --omit=dev` na raiz e em `services/ai`: zero high/critical em
   dependência de runtime. Revisar e mergear os PRs do Dependabot.
3. Logs das edge functions e do serviço de IA: picos de 401, 429, 5xx.
4. Edge functions publicadas = as do repositório (nada órfão com
   `verify_jwt = false`).

**Mensal**
- VPS: `apt upgrade`, imagem base `node:24-alpine` atualizada, `ufw status`,
  `fail2ban-client status sshd`, portas publicadas pelo Docker, backup do `.env`.
- Usuários do Auth e chaves: rotação se houver suspeita; conferir que só a
  publishable key está no frontend.
- Revisar este documento.

## Achados aceitos (não são falha)

- Advisor "SECURITY DEFINER executável por authenticated" em
  `get_billing_period`, `calculate_financial_health_score`,
  `upsert_monthly_goals`, `get_unlock_progress`: intencional, com checagem de
  dono por dentro. Somem quando as funções saírem na limpeza do banco.
- Advisor "tabela visível no GraphQL": só revela nome de tabela; os dados
  seguem protegidos por RLS. Se o app não usar GraphQL, a extensão
  `pg_graphql` pode ser removida.
- CORS `*` nas edge functions: a autenticação é por Bearer token, não por
  cookie, então outra origem não consegue agir em nome do usuário.

## Pendências que só o dono da conta faz

- Ativar proteção contra senha vazada no Supabase (Auth → Providers → Email).
- Faturamento do Gemini (no gratuito o Google pode usar o conteúdo enviado).
- Regenerar a publishable key.
- Backup do `.env` da VPS fora dela.
