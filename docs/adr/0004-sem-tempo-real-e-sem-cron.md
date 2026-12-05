# ADR 0004 — Sem tempo real e sem cron

- Estado: aceito (05/12/2026)

## Contexto
O dado só muda quando a pessoa importa ou edita. Alertas, recorrentes e
exportações agendadas saíram do escopo; os jobs de cron foram removidos no
PR 47.

## Decisão
Nenhum canal Realtime e nenhum job agendado no banco ou em functions. Depois
de uma mutação, o frontend invalida as queries do React Query.

## Consequências
- Nenhuma function roda sem JWT de usuário; menos superfície de ataque.
- Lembretes ao usuário saem do aparelho (.ics), não do servidor.

## Revisitar quando
Surgir e-mail ou lembrete automático que precise de execução no servidor.
