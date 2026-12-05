import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { execSync } from "node:child_process";

/*
 * Os componentes da casca carregam classes-gancho (app-main, app-bottom-nav…)
 * cujo estilo mora em src/index.css. Se alguém apagar a regra do CSS, a classe
 * vira lixo silencioso; se apagar a classe do componente, a regra vira código
 * morto. Este teste amarra os dois lados.
 */
const root = process.cwd();
const css = readFileSync(resolve(root, "src/index.css"), "utf8");
const read = (p: string) => readFileSync(resolve(root, p), "utf8");

const hooks: Array<[string, string[]]> = [
  ["app-main", ["src/components/AppLayout.tsx"]],
  ["app-bottom-nav", ["src/components/BottomNav.tsx"]],
  ["app-topbar", ["src/components/AppLayout.tsx"]],
  ["command-root", ["src/components/ui/command.tsx"]],
  ["chat-bubble-assistant", ["src/components/chat/MessageBubble.tsx"]],
  ["chat-page", ["src/pages/ChatAssistant.tsx"]],
  ["card-surface", ["src/components/ui/card.tsx"]],
];

const grepSrc = (pattern: string) =>
  execSync(
    `grep -rnoE "${pattern}" src --include='*.tsx' --include='*.ts' --exclude='*.test.*' --exclude=toast.tsx || true`,
    { cwd: root, encoding: "utf8" },
  )
    .split("\n")
    .filter(Boolean);

describe("visual vidro", () => {
  it.each(hooks)("gancho %s tem regra no CSS e é usado nos componentes", (hook, files) => {
    expect(css).toMatch(new RegExp(`:root \\.${hook}\\s*\\{`));
    for (const f of files) expect(read(f)).toContain(hook);
  });

  it("a chave antiga [data-visual] não volta", () => {
    expect(css).not.toContain("data-visual");
    expect(read("index.html")).not.toContain("data-visual");
  });

  it("cor de status vem de token, não de classe de paleta crua", () => {
    // text-green-500 & cia ignoram o tema e não têm contraste garantido sobre o
    // branco/preto puros. Use text-success, bg-destructive/10, border-warning/30,
    // bg-info, bg-chart-4… (ver docs/design-system.md). toast.tsx é do shadcn.
    expect(
      grepSrc("(text|bg|border|from|to|via)-(green|red|yellow|orange|blue|amber|emerald|purple|gray|slate|zinc)-[0-9]{2,3}"),
    ).toEqual([]);
  });

  it("páginas não trazem degradê de fundo: o fundo do app é chapado", () => {
    expect(grepSrc("bg-gradient-to-|gradient-primary|gradient-card")).toEqual([]);
  });

  it("gráficos em CSS, sem recharts; tokens --chart-* nos dois temas", () => {
    // O Raio-X desenha as barras em CSS (plano de arquitetura, P8): o chunk
    // do recharts pesava 106 KB gzip.
    expect(read("package.json")).not.toMatch(/"recharts"/);
    expect(grepSrc("from .recharts")).toEqual([]);
    for (let n = 1; n <= 6; n++) {
      // claro (:root) e escuro (.dark)
      expect(css.match(new RegExp(`--chart-${n}:`, "g"))?.length).toBe(2);
    }
  });
});
