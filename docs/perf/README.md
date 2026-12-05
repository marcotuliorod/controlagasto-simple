# Orçamentos de performance

Aprovados em 05/12/2026 (ADR 0006). Metas de partida: importação e IA ainda não
têm tráfego real; revisão com os primeiros 30 dias de beta.

| Área | Orçamento | Onde mede |
| --- | --- | --- |
| LCP no celular (p75, usuário real) | ≤ 2,5 s | Web Vitals enviados pelo app |
| INP (p75) | ≤ 200 ms | Web Vitals |
| CLS (p75) | ≤ 0,1 | Web Vitals |
| JS inicial | ≤ 130 KB gzip | Check de bundle no CI |
| JS de cada tela (entrada + rota) | ≤ 220 KB gzip | Check de bundle no CI |
| Lighthouse mobile, Raio-X e Importar | Performance ≥ 0,85 | Lighthouse CI |
| Importar CSV/OFX até 500 linhas | p95 ≤ 3 s até a prévia | Log da function |
| Importar PDF lido por regra | p95 ≤ 6 s | Log da function |
| Importar PDF que cai na IA | p95 ≤ 45 s, com progresso visível | Log da function (teto da function: 150 s) |
| Primeira resposta da educadora | p95 ≤ 8 s | Log da function e do serviço |
| Diagnóstico do Raio-X | p95 ≤ 10 s; com cache ≤ 1 s | Log da function |
| `get_cycle_summary` | p95 ≤ 150 ms com 2.000 despesas | `pg_stat_statements` |
| Erros 5xx de function | < 1% das chamadas na semana | Log da function |
| Serviço de IA no ar | ≥ 99% na semana | Monitor a cada 15 min |

## Linha de base (05/12/2026, `main` ed582c9)

| Medida | Valor |
| --- | --- |
| JS inicial | 155 KB gzip (506 KB minificado) |
| CSS inicial | 12 KB gzip |
| Maior chunk sob demanda | recharts, 106 KB gzip |
| Precache do service worker | 84 arquivos, 2,0 MB |
| Banco | 27 tabelas, 81 índices (20 sem uso) |

Depois da #94 (05/12/2026): JS inicial 89,6 KB gzip, sem cliente Supabase
nem Tooltip na entrada; maior tela logada (Dashboard,
com o layout) 214 KB. Teto do CI: entrada 100 KB, tela 220 KB. O cliente
Supabase continua trazendo realtime-js e storage-js (o pacote não permite
tirar); ele só carrega nas telas que precisam.

## Relatórios

Resumos mensais ficam em `docs/perf/AAAA-MM.md`.

## Como medir

- **Bundle:** `npm run build && npm run check:bundle`. Limites em
  `scripts/bundle-budget.json` (entrada 100 KB, tela 220 KB). O job "Bundle Budget" do CI
  falha acima deles e escreve a tabela por tela no resumo do job.
- **Functions:** cada chamada grava uma linha
  `{"evt":"perf","fn":...,"status":...,"total_ms":...}` no log
  (`supabase/functions/_shared/timing.ts`); chamadas ao serviço de IA saem
  como `"fn":"ai-service"` com a rota. Só números e rótulos fixos, nunca dado
  da pessoa. Consulta da revisão semanal (`query_logs`, janela de 24 h):

  ```sql
  select JSONExtractString(event_message, 'fn') fn, count() n,
         quantile(0.5)(JSONExtractFloat(event_message, 'total_ms')) p50,
         quantile(0.95)(JSONExtractFloat(event_message, 'total_ms')) p95,
         countIf(JSONExtractInt(event_message, 'status') >= 500) e5xx
  from logs
  where source = 'function_logs' and startsWith(event_message, '{"evt":"perf"')
  group by fn
  ```
- **Disponibilidade:** `.github/workflows/monitor.yml`, detalhes em
  `deploy/ai-service/README.md`.
