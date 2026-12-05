#!/usr/bin/env node
/**
 * Orçamento de bundle (docs/perf/README.md, ADR 0006).
 *
 * Lê o manifest do Vite em dist/.vite/manifest.json e soma o JS gzip de:
 *  - entrada: tudo que o index.html carrega antes da primeira tela;
 *  - cada página lazy de src/pages/: entrada + o que só ela puxa.
 * Falha (exit 1) se algum número passar do limite em scripts/bundle-budget.json.
 *
 * Uso: npm run build && node scripts/check-bundle.mjs
 */
import { readFileSync, existsSync, appendFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { join } from "node:path";

const dist = process.argv[2] ?? "dist";
const manifestPath = join(dist, ".vite", "manifest.json");
if (!existsSync(manifestPath)) {
  console.error(`Sem ${manifestPath}. Rode 'npm run build' antes (build.manifest ligado no vite.config.ts).`);
  process.exit(2);
}
const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
const budget = JSON.parse(readFileSync(new URL("./bundle-budget.json", import.meta.url), "utf8"));

const gzCache = new Map();
const gz = (file) => {
  if (!gzCache.has(file)) gzCache.set(file, gzipSync(readFileSync(join(dist, file)), { level: 9 }).length);
  return gzCache.get(file);
};

/** Chaves alcançáveis por import estático a partir de `key`. */
function closure(key, seen = new Set()) {
  if (seen.has(key)) return seen;
  seen.add(key);
  for (const dep of manifest[key]?.imports ?? []) closure(dep, seen);
  return seen;
}
const kb = (bytes) => bytes / 1024;
const sumJs = (keys) =>
  [...keys].reduce((acc, k) => acc + (manifest[k]?.file?.endsWith(".js") ? gz(manifest[k].file) : 0), 0);

const entryKey = Object.keys(manifest).find((k) => manifest[k].isEntry);
const entryKeys = closure(entryKey);
const entryBytes = sumJs(entryKeys);

const rows = [];
const failures = [];
rows.push(["(entrada)", kb(entryBytes), budget.entryKb]);
if (kb(entryBytes) > budget.entryKb) failures.push(`entrada: ${kb(entryBytes).toFixed(1)} KB > ${budget.entryKb} KB`);

// Telas logadas também baixam o AppLayout (lazy no App.tsx) antes de aparecer.
const layoutKeys = manifest[budget.layout] ? closure(budget.layout) : new Set();
const publicPages = new Set(budget.publicPages ?? []);

for (const [key, item] of Object.entries(manifest)) {
  if (!item.isDynamicEntry || !key.startsWith("src/pages/")) continue;
  const name = key.replace("src/pages/", "").replace(/\.tsx?$/, "");
  const reach = closure(key);
  if (!publicPages.has(name)) for (const k of layoutKeys) reach.add(k);
  const own = [...reach].filter((k) => !entryKeys.has(k));
  const total = kb(entryBytes + sumJs(own));
  rows.push([name, total, budget.routeKb]);
  if (total > budget.routeKb) failures.push(`${name}: ${total.toFixed(1)} KB > ${budget.routeKb} KB`);
}

rows.sort((a, b) => b[1] - a[1]);
const table = [
  "| Tela | JS gzip (KB) | Limite (KB) |",
  "| --- | ---: | ---: |",
  ...rows.map(([n, v, l]) => `| ${n} | ${v.toFixed(1)} | ${l} |`),
].join("\n");
console.log(table);
if (process.env.GITHUB_STEP_SUMMARY) {
  appendFileSync(process.env.GITHUB_STEP_SUMMARY, `### Orçamento de bundle\n\n${table}\n`);
}

if (failures.length) {
  console.error(`\nAcima do orçamento (scripts/bundle-budget.json):\n- ${failures.join("\n- ")}`);
  console.error("Reduza o JS ou justifique no PR e ajuste o limite (ADR 0006).");
  process.exit(1);
}
console.log("\nDentro do orçamento.");
