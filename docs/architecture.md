# Arquitetura

Versão enxuta (dez/2026): importação de extrato/fatura + IA educadora. O app
roda em três lugares e não tem servidor próprio. Decisões que sustentam esta
forma estão em [`docs/adr/`](adr/); orçamentos de performance em
[`docs/perf/`](perf/README.md).

Plano de avaliação aprovado em 05/12/2026:
https://claude.ai/artifact/USaqpZMqBzLhyo2YXFyaMh

## Onde cada parte roda

```
Celular / navegador
  └─ SPA React (PWA) servida pela Vercel
       ├─ supabase-js ── Auth (JWT do usuário)
       ├─ supabase-js ── Postgres via REST/RPC (RLS em toda tabela)
       └─ functions.invoke ── Edge functions (Deno, no Supabase)
                                 ├─ Postgres (service role só quando precisa)
                                 └─ services/ai na VPS (JWT do usuário repassado)
                                        └─ fornecedor de IA (hoje Gemini)
```

| Parte | Onde | Responsabilidade |
| --- | --- | --- |
| Frontend | Vercel (estático) | Telas, cache de servidor via React Query, service worker só com precache |
| Auth + Postgres | Supabase | Identidade, dados, agregação do ciclo (`get_cycle_summary`), RLS |
| Edge functions | Supabase | `process-import-file`, `generate-insights`, `chat-assistant`, `delete-account` |
| Serviço de IA | VPS (Docker) | Única porta para fornecedor de IA; timeout, retry, cache, redação de PII |

## Fluxos principais

### Importação (única entrada de gasto)

1. A pessoa envia CSV, OFX ou PDF em `/import-transactions`.
2. `process-import-file` valida o JWT, lê o arquivo e classifica cada linha
   (`_shared/transactionClassification.ts`).
3. PDF: leitura determinística por layout (`_shared/statementParser.ts`);
   só layout desconhecido vai para a IA (ADR 0002).
4. A prévia volta para o navegador; a pessoa confere e confirma.
5. Só `expense` (e transferências confirmadas) vira linha em `expenses`;
   renda e aportes vão para `money_movements`.

### Raio-X e educadora

1. O Raio-X lê `get_cycle_summary` (uma chamada, agregada no banco, pelo ciclo
   de faturamento — ADR 0005).
2. O diagnóstico em texto vem de `generate-insights`; a conversa, de
   `chat-assistant`. Ambas chamam `services/ai` por `_shared/aiService.ts`.

## O que não existe (de propósito)

- Servidor de aplicação próprio (ADR 0001).
- Tempo real, cron e push (ADR 0004).
- Chamada direta a fornecedor de IA fora de `services/ai/src/providers/` (ADR 0003).
- Lançamento manual de despesa.

## Pontos de atenção conhecidos

- O serviço de IA é uma instância única na VPS; se cair, PDF desconhecido e
  educadora param juntos. Monitor e healthcheck estão no plano (P4).
- Logs do Supabase no plano Free duram 1 dia; a medição de latência depende da
  agregação diária descrita em `docs/perf/README.md`.

## Testes e CI

Ver `docs/testing.md`. O CI roda lint, typecheck, Vitest, testes Deno de
`_shared/`, E2E com Supabase local, testes do serviço de IA e Lighthouse.
