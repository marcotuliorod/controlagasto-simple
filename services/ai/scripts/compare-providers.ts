/**
 * Roda os mesmos casos em dois provedores e grava tempo e resposta lado a lado.
 *
 * Uso (fora da produção, com chaves de teste no ambiente):
 *   GEMINI_API_KEY=... MARITACA_API_KEY=... \
 *   COMPARE_GEMINI_MODEL=gemini-3.1-flash-lite COMPARE_MARITACA_MODEL=sabiazinho-4-br-sp \
 *   node scripts/compare-providers.ts scripts/compare-cases.example.json > resultado.jsonl
 *
 * Cada linha da saída: {id, kind, provider, ms, ok, error?, output?}.
 * Use só casos sintéticos ou anonimizados: o arquivo de saída repete as respostas.
 * Um provedor sem chave no ambiente é pulado.
 */
import { readFileSync } from "node:fs";
import { createGeminiProvider } from "../src/providers/gemini.ts";
import { createMaritacaProvider } from "../src/providers/maritaca.ts";
import type { LLMProvider } from "../src/providers/types.ts";
import { createFinancialAssistant } from "../src/domain/FinancialAssistant.ts";
import { createFinancialInsights } from "../src/domain/FinancialInsights.ts";
import { createTransactionClassification } from "../src/domain/TransactionClassification.ts";
import { AIError } from "../src/shared/errors.ts";

type Case =
  | { id: string; kind: "chat"; question: string; context: unknown }
  | { id: string; kind: "insights"; context: unknown }
  | { id: string; kind: "statement"; text: string };

const file = process.argv[2];
if (!file) {
  console.error("Informe o arquivo de casos. Ver scripts/compare-cases.example.json");
  process.exit(1);
}
const cases = JSON.parse(readFileSync(file, "utf8")) as Case[];

const providers: LLMProvider[] = [];
if (process.env["GEMINI_API_KEY"]) {
  providers.push(
    createGeminiProvider({
      apiKey: process.env["GEMINI_API_KEY"],
      ...(process.env["COMPARE_GEMINI_MODEL"] && { model: process.env["COMPARE_GEMINI_MODEL"] }),
    }),
  );
}
if (process.env["MARITACA_API_KEY"]) {
  providers.push(
    createMaritacaProvider({
      apiKey: process.env["MARITACA_API_KEY"],
      ...(process.env["COMPARE_MARITACA_MODEL"] && { model: process.env["COMPARE_MARITACA_MODEL"] }),
    }),
  );
}
if (providers.length === 0) {
  console.error("Nenhuma chave no ambiente (GEMINI_API_KEY, MARITACA_API_KEY).");
  process.exit(1);
}

async function run(provider: LLMProvider, c: Case): Promise<unknown> {
  switch (c.kind) {
    case "chat":
      return createFinancialAssistant(provider).ask({
        question: c.question,
        context: c.context as never,
      });
    case "insights":
      return createFinancialInsights(provider).generate(c.context as never);
    case "statement":
      return createTransactionClassification(provider).fromText(c.text);
  }
}

for (const c of cases) {
  for (const provider of providers) {
    const started = performance.now();
    try {
      const output = await run(provider, c);
      const ms = Math.round(performance.now() - started);
      console.log(JSON.stringify({ id: c.id, kind: c.kind, provider: provider.name, ms, ok: true, output }));
    } catch (error) {
      const ms = Math.round(performance.now() - started);
      const kind = error instanceof AIError ? error.kind : "unknown";
      const detail = error instanceof Error ? error.message.slice(0, 200) : String(error);
      console.log(JSON.stringify({ id: c.id, kind: c.kind, provider: provider.name, ms, ok: false, error: kind, detail }));
    }
  }
}
