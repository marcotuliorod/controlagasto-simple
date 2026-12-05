# ADR 0001 — SPA estática na Vercel + Supabase como único backend

- Estado: aceito (05/12/2026)

## Contexto
O produto tem 7 telas, poucos usuários e uma pessoa mantendo. Toda regra de
acesso cabe em RLS e o processamento pesado (importação, IA) já roda em edge
functions.

## Decisão
O frontend é uma SPA React servida como estático pela Vercel. Dados, auth e
funções ficam no Supabase. Não existe servidor de aplicação próprio; a única
exceção é o serviço de IA (ADR 0003).

## Consequências
- Custo e operação mínimos; deploy do frontend = merge na `main`.
- Sem SSR: páginas públicas dependem de meta tags estáticas para SEO.
- Todo dado sensível precisa de RLS ou de função `SECURITY DEFINER` com guarda.

## Revisitar quando
As páginas públicas de guia por banco (#85) precisarem de SSR para SEO.
