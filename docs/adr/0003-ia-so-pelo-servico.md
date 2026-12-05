# ADR 0003 — IA só pelo serviço `services/ai`

- Estado: aceito (05/12/2026)

## Contexto
Fornecedor de IA muda por preço, cota e política de dados. Espalhar chamadas
diretas pelas functions prende o app a um fornecedor e duplica timeout, retry
e redação de PII.

## Decisão
Edge functions chamam só `services/ai` (via `_shared/aiService.ts`), repassando
o JWT do usuário. O fornecedor é escolhido em `services/ai/src/config.ts`;
`domain/` não importa de `providers/` além de `providers/types.ts`.

## Consequências
- Trocar de fornecedor = um adapter novo + um caso em `config.ts`.
- O serviço é ponto único de falha enquanto rodar numa só VPS: precisa de
  healthcheck, limite de memória e monitor externo.
- Deploy do serviço depende do acesso do Marco à VPS.

## Revisitar quando
Latência ou disponibilidade do serviço ficar fora do orçamento por 2 meses.
