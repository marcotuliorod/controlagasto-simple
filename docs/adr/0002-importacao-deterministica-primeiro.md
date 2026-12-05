# ADR 0002 — Gasto só por importação; leitura determinística antes da IA

- Estado: aceito (05/12/2026)

## Contexto
Lançamento manual e OCR de cupom saíram na redução de escopo. IA é a parte
mais cara, mais lenta e menos previsível do fluxo.

## Decisão
Gasto entra só por `process-import-file`. CSV e OFX são sempre lidos por
regra. PDF passa por `_shared/statementParser.ts`; só layout que a regra não
reconhece vai para a IA.

## Consequências
- Importação típica sem custo de IA e com latência de segundos.
- Cada banco novo pede layout e fixture em `_shared/` (ver #53).
- O caminho de PDF com IA não tem E2E (depende do serviço no ar).

## Revisitar quando
Mais de 30% das importações de PDF caírem na IA.
