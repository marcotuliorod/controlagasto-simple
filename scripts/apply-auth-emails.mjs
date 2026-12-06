#!/usr/bin/env node
/**
 * Aplica no projeto Supabase de produção o SMTP do Resend e os templates de
 * e-mail em pt-BR (supabase/templates/*.html). Ver docs/emails.md.
 *
 * Variáveis (nenhuma fica no repositório):
 *   SUPABASE_ACCESS_TOKEN  token pessoal do Supabase (supabase.com/dashboard/account/tokens)
 *   SUPABASE_PROJECT_REF   ref do projeto
 *   RESEND_API_KEY         chave do Resend (vira a senha do SMTP)
 *   SMTP_SENDER            remetente num domínio verificado no Resend
 *
 *   node scripts/apply-auth-emails.mjs           # só mostra o que mudaria
 *   node scripts/apply-auth-emails.mjs --apply   # aplica
 */
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const { SUPABASE_ACCESS_TOKEN, SUPABASE_PROJECT_REF, RESEND_API_KEY, SMTP_SENDER } = process.env;
const apply = process.argv.includes("--apply");

for (const [k, v] of Object.entries({ SUPABASE_ACCESS_TOKEN, SUPABASE_PROJECT_REF, RESEND_API_KEY, SMTP_SENDER })) {
  if (!v) { console.error(`Falta a variável ${k}.`); process.exit(1); }
}

// Assuntos iguais aos de supabase/config.toml.
const TEMPLATES = {
  confirmation: "Confirme seu e-mail para começar",
  recovery: "Seu link para criar uma nova senha",
  email_change: "Confirme seu novo e-mail",
  magic_link: "Seu link para entrar",
  invite: "Seu convite para o Entenda seus Gastos",
};

const body = {
  smtp_host: "smtp.resend.com",
  smtp_port: "465",
  smtp_user: "resend",
  smtp_pass: RESEND_API_KEY,
  smtp_admin_email: SMTP_SENDER,
  smtp_sender_name: "Entenda seus Gastos",
  mailer_otp_exp: 3600,
};
for (const [name, subject] of Object.entries(TEMPLATES)) {
  body[`mailer_subjects_${name}`] = subject;
  body[`mailer_templates_${name}_content`] = readFileSync(resolve(root, `supabase/templates/${name}.html`), "utf8");
}

const url = `https://api.supabase.com/v1/projects/${SUPABASE_PROJECT_REF}/config/auth`;
const headers = { Authorization: `Bearer ${SUPABASE_ACCESS_TOKEN}`, "Content-Type": "application/json" };

const current = await fetch(url, { headers });
if (!current.ok) { console.error(`GET ${current.status}: ${await current.text()}`); process.exit(1); }
const cfg = await current.json();

// Campo que a API não conhece = nome errado aqui; aborta antes de escrever.
const unknown = Object.keys(body).filter((k) => !(k in cfg));
if (unknown.length) { console.error(`Campos desconhecidos na API: ${unknown.join(", ")}`); process.exit(1); }

for (const k of Object.keys(body)) {
  const before = k === "smtp_pass" ? (cfg[k] ? "(definida)" : "(vazia)") : String(cfg[k] ?? "").slice(0, 60);
  const after = k === "smtp_pass" ? "(chave do Resend)" : String(body[k]).slice(0, 60);
  if (k === "smtp_pass" || before !== after) console.log(`${k}: ${JSON.stringify(before)} -> ${JSON.stringify(after)}`);
}
console.log(`mailer_autoconfirm (confirmação de e-mail desligada?): ${cfg.mailer_autoconfirm}`);

if (!apply) { console.log("\nNada aplicado. Rode com --apply para gravar."); process.exit(0); }

const res = await fetch(url, { method: "PATCH", headers, body: JSON.stringify(body) });
if (!res.ok) { console.error(`PATCH ${res.status}: ${await res.text()}`); process.exit(1); }
console.log("\nAplicado.");
