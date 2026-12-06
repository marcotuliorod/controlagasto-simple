import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

// E-mails de autenticação (docs/emails.md). Mesmos nomes no config.toml e em
// scripts/apply-auth-emails.mjs, que leva os HTMLs para produção.
const NAMES = ["confirmation", "recovery", "email_change", "magic_link", "invite"];
const root = process.cwd();
const read = (p: string) => readFileSync(resolve(root, p), "utf8");

describe("templates de e-mail", () => {
  const config = read("supabase/config.toml");
  const script = read("scripts/apply-auth-emails.mjs");

  it.each(NAMES)("%s: tem o link, está em pt-BR e segue o guia", (name) => {
    const html = read(`supabase/templates/${name}.html`);
    expect(html).toContain("{{ .ConfirmationURL }}");
    expect(html).toContain('lang="pt-BR"');
    expect(html).not.toMatch(/!\s*</); // sem exclamação (docs/guia-de-linguagem.md)
    expect(html).not.toMatch(/\b(Confirm your|Reset Password|Magic Link)\b/);
  });

  it.each(NAMES)("%s: assunto igual no config.toml e no script de produção", (name) => {
    const fromConfig = config.match(new RegExp(`\\[auth\\.email\\.template\\.${name}\\]\\nsubject = "([^"]+)"`))?.[1];
    expect(fromConfig).toBeTruthy();
    expect(script).toContain(`${name}: "${fromConfig}"`);
  });

  it("o prazo escrito nos textos é o mesmo configurado", () => {
    expect(config).toMatch(/otp_expiry = 3600/);
    expect(script).toContain("mailer_otp_exp: 3600");
  });
});
