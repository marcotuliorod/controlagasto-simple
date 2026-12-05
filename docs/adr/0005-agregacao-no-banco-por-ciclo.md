# ADR 0005 — Agregação do ciclo no banco

- Estado: aceito (05/12/2026)

## Contexto
O app usa ciclo de faturamento (dia 1–28), não mês civil. Somar no navegador
baixa todas as despesas do período e repete a regra do ciclo em vários lugares.

## Decisão
Totais do ciclo vêm de RPC (`get_cycle_summary`, `get_billing_period`), que
usa o índice `(user_id, date)`. Functions usam `_shared/billingPeriod.ts`.
O frontend só lista linhas quando a tela é uma lista.

## Consequências
- Uma chamada por tela de resumo; payload pequeno.
- Mudança de regra de ciclo acontece em SQL e em `billingPeriod.ts`, com teste.

## Revisitar quando
O p95 de `get_cycle_summary` passar de 150 ms.
