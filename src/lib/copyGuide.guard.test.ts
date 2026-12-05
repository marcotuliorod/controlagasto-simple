import { describe, it, expect } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";

// Guia de linguagem (docs/guia-de-linguagem.md): toast diz o que aconteceu,
// sem "com sucesso", sem exclamação no fim, sem emoji, e erro nunca é só "Erro".
//
// BASELINE guarda quantos toasts fora do padrão cada arquivo tinha quando a
// regra entrou (12/2026). A contagem só pode cair: ao corrigir um arquivo,
// baixe o número aqui (ou apague a linha). Arquivo novo entra já no padrão.
const BASELINE: Record<string, number> = {
  "src/components/FinancialHealthScore.tsx": 2,
  "src/hooks/useCategoryGoals.ts": 2,
  "src/hooks/useImportTransactions.ts": 2,
  "src/hooks/useProfile.ts": 1,
  "src/pages/AccountProfile.tsx": 1,
  "src/pages/Auth.tsx": 2,
  "src/pages/DeleteAccount.tsx": 1,
  "src/pages/EditExpense.tsx": 1,
  "src/pages/ExpensesVirtualized.tsx": 1,
  "src/pages/Onboarding.tsx": 1,
  "src/pages/Reports.tsx": 3,
  "src/providers/PWAInstallProvider.tsx": 1,
};

const TOAST = /toast\.(?:success|error|info|warning)\(\s*(["'`])((?:\\.|(?!\1).)*)\1/g;

export function copyViolations(text: string): string | null {
  const t = text.trim();
  if (/com sucesso/i.test(t)) return 'usa "com sucesso"';
  if (/!$/.test(t)) return "termina com exclamação";
  if (/^erro\.?$/i.test(t)) return 'erro sem dizer o que falhou';
  if (/\p{Extended_Pictographic}/u.test(t)) return "tem emoji";
  return null;
}

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.(tsx?|jsx?)$/.test(name) && !/\.test\./.test(name) ? [path] : [];
  });
}

describe("regras de texto dos toasts", () => {
  it("reconhece os casos do guia", () => {
    expect(copyViolations("Despesa atualizada com sucesso")).toBeTruthy();
    expect(copyViolations("Meta salva!")).toBeTruthy();
    expect(copyViolations("Erro")).toBeTruthy();
    expect(copyViolations("App instalado 🎉")).toBeTruthy();
    expect(copyViolations("Gasto atualizado")).toBeNull();
    expect(copyViolations("Não foi possível salvar. Tente de novo.")).toBeNull();
  });

  const root = process.cwd();
  const found: Record<string, string[]> = {};
  for (const file of sourceFiles(resolve(root, "src"))) {
    const src = readFileSync(file, "utf8");
    for (const m of src.matchAll(TOAST)) {
      const why = copyViolations(m[2]);
      if (why) (found[relative(root, file)] ??= []).push(`"${m[2]}" (${why})`);
    }
  }

  it("nenhum arquivo passa da contagem registrada", () => {
    const over = Object.entries(found)
      .filter(([file, list]) => list.length > (BASELINE[file] ?? 0))
      .map(([file, list]) => `${file}: ${list.join("; ")}`);
    expect(over, "Siga docs/guia-de-linguagem.md").toEqual([]);
  });
});
