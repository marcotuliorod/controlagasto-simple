# ADRs (registros de decisão de arquitetura)

Cada arquivo registra uma decisão que vale para o projeto inteiro: contexto,
decisão, consequências e quando revisitar. Antes de mudar algo que um ADR
cobre, escreva um ADR novo que o substitua — não edite a decisão antiga.

| ADR | Decisão | Estado |
| --- | --- | --- |
| [0001](0001-spa-vercel-supabase.md) | SPA na Vercel + Supabase como único backend | Aceito |
| [0002](0002-importacao-deterministica-primeiro.md) | Gasto só por importação; leitura determinística antes da IA | Aceito |
| [0003](0003-ia-so-pelo-servico.md) | IA só pelo serviço `services/ai` | Aceito |
| [0004](0004-sem-tempo-real-e-sem-cron.md) | Sem tempo real e sem cron | Aceito |
| [0005](0005-agregacao-no-banco-por-ciclo.md) | Agregação do ciclo no banco | Aceito |
| [0006](0006-orcamentos-de-performance.md) | Orçamentos de performance no CI e na rotina | Aceito |

Formato: `NNNN-titulo-curto.md`, aprovado pelo Marco na tarefa de arquitetura.
