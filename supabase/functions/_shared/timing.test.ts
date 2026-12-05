import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { startTimer, withTiming } from "./timing.ts";

function clock(...ticks: number[]) {
  let i = 0;
  return () => ticks[Math.min(i++, ticks.length - 1)];
}

Deno.test("linha traz fn, status, total e etapas somadas", async () => {
  // t0=0; step a: 10→30; step a: 40→45; end: 100
  const perf = startTimer("generate-insights", clock(0, 10, 30, 40, 45, 100));
  await perf.step("ai", () => 1);
  await perf.step("ai", () => 2);
  const line = perf.end(200);
  assertEquals(line, { evt: "perf", fn: "generate-insights", status: 200, total_ms: 100, ai_ms: 25 });
});

Deno.test("etapa que lança ainda é medida", async () => {
  const perf = startTimer("x", clock(0, 0, 7, 9));
  await perf.step("db", () => Promise.reject(new Error("falhou"))).catch(() => {});
  assertEquals(perf.end(500).db_ms, 7);
});

Deno.test("tag descarta texto livre (nunca grava dado pessoal)", () => {
  const perf = startTimer("x", clock(0, 1));
  perf.tag("path", "pdf_rule");
  perf.tag("bank", "Banco do João");
  perf.tag("file", "extrato-maria@email.com.pdf");
  perf.tag("used_ai", true);
  perf.count("rows", 12.4);
  perf.count("Bad Key", 3);
  const line = perf.end(200);
  assertEquals(line.path, "pdf_rule");
  assertEquals("bank" in line, false);
  assertEquals("file" in line, false);
  assertEquals(line.used_ai, true);
  assertEquals(line.rows, 12);
  assertEquals("Bad Key" in line, false);
});

Deno.test("withTiming grava o status da resposta e 500 quando o handler lança", async () => {
  const logs: string[] = [];
  const orig = console.log;
  console.log = (s: string) => logs.push(s);
  try {
    const ok = withTiming("f", () => Promise.resolve(new Response("x", { status: 201 })));
    await ok(new Request("http://x", { method: "POST" }));
    const boom = withTiming("f", () => Promise.reject(new Error("x")));
    await boom(new Request("http://x", { method: "POST" })).catch(() => {});
    await ok(new Request("http://x", { method: "OPTIONS" }));
  } finally {
    console.log = orig;
  }
  assertEquals(logs.length, 2);
  assertEquals(JSON.parse(logs[0]).status, 201);
  assertEquals(JSON.parse(logs[1]).status, 500);
});
