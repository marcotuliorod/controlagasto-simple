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

O check de bundle entra com a linha de base como teto e desce para 130 KB
quando as telas da versão enxuta estiverem no ar.

## Relatórios

Resumos mensais ficam em `docs/perf/AAAA-MM.md`.
