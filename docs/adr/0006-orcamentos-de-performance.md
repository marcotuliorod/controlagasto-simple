# ADR 0006 — Orçamentos de performance no CI e na rotina

- Estado: aceito (05/12/2026)

## Contexto
Até dez/2026 não havia medição de produção nem limite de bundle; performance
só era vista quando alguém reclamava.

## Decisão
Os limites de `docs/perf/README.md` são contrato. Os de frontend viram check
do CI; os de produção são lidos na revisão semanal da tarefa de arquitetura.
PR que estoura um limite só entra com justificativa escrita no próprio PR.

## Consequências
- Dependência nova e tela nova passam a ter custo visível no PR.
- Os limites são revistos a cada trimestre com dados reais.

## Revisitar quando
A cada trimestre.
