# E-mails do app

O app só envia os e-mails de autenticação do Supabase (cadastro, senha, troca
de e-mail, link de acesso, convite). Textos em `supabase/templates/*.html`,
seguindo `docs/guia-de-linguagem.md`. Dono: tarefa de comunicação.

## Envio

SMTP do **Resend** (a mesma conta dos outros projetos do Marco), remetente num
domínio verificado nela. Enquanto o domínio próprio não for comprado (issue
#81), o remetente fica no `mtrm.tech`.

| Campo | Valor |
| --- | --- |
| Host | `smtp.resend.com` |
| Porta | `465` |
| Usuário | `resend` |
| Senha | a chave de API do Resend |
| Nome do remetente | `Entenda seus Gastos` |

Os links valem 1 hora (`otp_expiry` / `mailer_otp_exp`), e os textos dizem isso.

## Onde vale cada coisa

- **Local / E2E:** `supabase/config.toml` (`[auth.email.template.*]`). O
  Inbucket do `supabase start` recebe tudo; nada sai de verdade.
- **Produção:** o `config.toml` não é aplicado ao projeto hospedado. Use
  `scripts/apply-auth-emails.mjs`, que lê os mesmos HTMLs e grava SMTP e
  templates pela Management API. Primeiro sem `--apply`, para ver a diferença.

Ao mudar um texto: edite o HTML, mantenha o assunto igual em `config.toml` e
no script, e rode o script em produção depois do merge.
