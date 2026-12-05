import { describe, it, expect } from "vitest";
import { SignJWT, generateKeyPair, exportJWK, createLocalJWKSet } from "jose";
import { createApp } from "./app.ts";
import { createKeyResolver } from "./auth.ts";
import { createFakeProvider, type FakeProvider } from "../providers/fake.ts";
import { AIError } from "../shared/errors.ts";
import type { Config } from "../config.ts";

const JWT_SECRET = "segredo-de-teste-com-tamanho-suficiente-para-hs256";

const STATEMENT_JSON = JSON.stringify({
  transactions: [
    { date: "2024-01-15", description: "MERCADO", amount: 150.5, type: "debit" },
  ],
});

async function makeToken(payload: Record<string, unknown> = {}, expiresIn = "1h") {
  return new SignJWT({ sub: "user-123", email: "a@b.com", role: "authenticated", ...payload })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(expiresIn)
    .sign(new TextEncoder().encode(JWT_SECRET));
}

function makeApp(
  provider: FakeProvider,
  jwtKeys?: Config["jwtKeys"],
  options?: Parameters<typeof createApp>[1],
) {
  const config: Config = {
    port: 0,
    jwtKeys: jwtKeys ?? createKeyResolver({ jwtSecret: JWT_SECRET }),
    allowedOrigins: ["http://localhost:8080"],
    provider,
  };
  return createApp(config, options);
}

/*
 * Os testes de JWT usam este helper porque precisam de UM endpoint autenticado
 * qualquer — era /v1/receipt, que saiu com o OCR de cupom.
 */
const statementRequest = (token?: string, body?: unknown) =>
  new Request("http://localhost/v1/statement", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token && { Authorization: `Bearer ${token}` }),
    },
    body: JSON.stringify(body ?? { mimeType: "application/pdf", data: "ZmFrZQ==" }),
  });

describe("GET /health", () => {
  it("responde sem exigir autenticação", async () => {
    const provider = createFakeProvider({ respondWith: STATEMENT_JSON });
    const response = await makeApp(provider).fetch(new Request("http://localhost/health"));

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({ status: "ok" });
  });
});

const post = (path: string, body: unknown, token?: string) =>
  new Request(`http://localhost${path}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token && { Authorization: `Bearer ${token}` }),
    },
    body: JSON.stringify(body),
  });

describe("POST /v1/statement", () => {
  it("extrai transações de um PDF", async () => {
    const provider = createFakeProvider({ respondWith: STATEMENT_JSON });
    const response = await makeApp(provider).fetch(
      post("/v1/statement", { mimeType: "application/pdf", data: "ZmFrZQ==" }, await makeToken()),
    );

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({ discarded: 0 });
  });

  it("aceita texto e redige PII antes de enviar", async () => {
    const provider = createFakeProvider({ respondWith: STATEMENT_JSON });
    await makeApp(provider).fetch(
      post("/v1/statement", { text: "CPF 123.456.789-01\n15/01/2024 MERCADO 150,50 D" }, await makeToken()),
    );

    const part = provider.calls[0]!.messages[0]!.parts[0]!;
    const enviado = part.type === "text" ? part.text : "";
    expect(enviado).not.toContain("123.456.789-01");
  });

  it("não aciona o provedor sem token", async () => {
    const provider = createFakeProvider({ respondWith: STATEMENT_JSON });
    const response = await makeApp(provider).fetch(
      post("/v1/statement", { mimeType: "application/pdf", data: "ZmFrZQ==" }),
    );

    expect(response.status).toBe(401);
    expect(provider.calls).toHaveLength(0);
  });
});

describe("POST /v1/insights", () => {
  const context = {
    currentMonth: "janeiro de 2024",
    currentTotal: 3500,
    previousTotal: 3000,
    monthVariation: 16.7,
    monthlyGoal: 4000,
    goalProgress: 87,
    totalExpenses: 42,
    topCategories: [{ name: "Alimentação", total: 1200 }],
    categoryGoals: [],
  };

  it("gera insights", async () => {
    const provider = createFakeProvider({
      respondWith: JSON.stringify({ insights: [{ type: "tip", message: "💡 dica" }] }),
    });
    const response = await makeApp(provider).fetch(
      post("/v1/insights", context, await makeToken()),
    );

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({ fallback: false });
  });

  it("reaproveita a resposta para o mesmo usuário e os mesmos números", async () => {
    const provider = createFakeProvider({
      respondWith: JSON.stringify({ insights: [{ type: "tip", message: "💡 dica" }] }),
    });
    const app = makeApp(provider);
    const token = await makeToken();

    const first = await app.fetch(post("/v1/insights", context, token));
    const second = await app.fetch(post("/v1/insights", context, token));

    expect(second.status).toBe(200);
    await expect(second.json()).resolves.toEqual(await first.json());
    expect(provider.calls).toHaveLength(1);
  });

  it("não reaproveita entre usuários nem com números diferentes", async () => {
    const provider = createFakeProvider({
      respondWith: JSON.stringify({ insights: [{ type: "tip", message: "💡 dica" }] }),
    });
    const app = makeApp(provider);

    await app.fetch(post("/v1/insights", context, await makeToken()));
    await app.fetch(post("/v1/insights", context, await makeToken({ sub: "outro-usuario" })));
    await app.fetch(
      post("/v1/insights", { ...context, currentTotal: 3600 }, await makeToken()),
    );

    expect(provider.calls).toHaveLength(3);
  });

  it("não aciona o provedor sem token", async () => {
    const provider = createFakeProvider({ respondWith: "{}" });
    const response = await makeApp(provider).fetch(post("/v1/insights", context));

    expect(response.status).toBe(401);
    expect(provider.calls).toHaveLength(0);
  });
});

describe("POST /v1/chat", () => {
  const body = {
    question: "Como estão meus gastos?",
    context: {
      totalSpent: 3500,
      monthlyGoal: 4000,
      percentageUsed: 87,
      topCategories: [],
      recentExpenses: [],
    },
  };

  it("responde a pergunta", async () => {
    const provider = createFakeProvider({ respondWith: "Você está dentro da meta." });
    const response = await makeApp(provider).fetch(post("/v1/chat", body, await makeToken()));

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ message: "Você está dentro da meta." });
  });

  it("não vaza o nome do usuário para o modelo", async () => {
    const provider = createFakeProvider({ respondWith: "ok" });
    await makeApp(provider).fetch(
      post("/v1/chat", { ...body, userName: "Maria Silva" }, await makeToken()),
    );

    expect(provider.calls[0]!.system ?? "").not.toContain("Maria Silva");
  });

  it("não aciona o provedor sem token", async () => {
    const provider = createFakeProvider({ respondWith: "ok" });
    const response = await makeApp(provider).fetch(post("/v1/chat", body));

    expect(response.status).toBe(401);
    expect(provider.calls).toHaveLength(0);
  });
});

/**
 * O Supabase hospedado assina com chave assimétrica (ES256, resolvida pelo
 * `kid` contra o JWKS do projeto); só o stack local ainda emite HS256.
 *
 * Estes testes existem porque a suíte inteira passava com HS256 enquanto o
 * projeto real devolvia 401 em token legítimo: verificar só o algoritmo do
 * ambiente de teste é verificar o ambiente de teste.
 */
describe("verificação de JWT assimétrico", () => {
  async function makeEs256Setup() {
    const { publicKey, privateKey } = await generateKeyPair("ES256", { extractable: true });
    const jwk = await exportJWK(publicKey);
    const kid = "chave-de-teste";
    const jwks = createLocalJWKSet({ keys: [{ ...jwk, kid, alg: "ES256", use: "sig" }] });

    const sign = (payload: Record<string, unknown> = {}) =>
      new SignJWT({ sub: "user-es256", email: "a@b.com", role: "authenticated", ...payload })
        .setProtectedHeader({ alg: "ES256", kid })
        .setIssuedAt()
        .setExpirationTime("1h")
        .sign(privateKey);

    return { jwks, sign };
  }

  it("aceita token ES256 resolvido pelo JWKS", async () => {
    const { jwks, sign } = await makeEs256Setup();
    const provider = createFakeProvider({ respondWith: STATEMENT_JSON });
    const app = makeApp(provider, createKeyResolver({ jwks }));

    const response = await app.fetch(statementRequest(await sign()));

    expect(response.status).toBe(200);
  });

  it("aceita HS256 e ES256 ao mesmo tempo, para a migração do Supabase", async () => {
    const { jwks, sign } = await makeEs256Setup();
    const provider = createFakeProvider({ respondWith: STATEMENT_JSON });
    const app = makeApp(provider, createKeyResolver({ jwks, jwtSecret: JWT_SECRET }));

    const assimetrico = await app.fetch(statementRequest(await sign()));
    const simetrico = await app.fetch(statementRequest(await makeToken()));

    expect(assimetrico.status).toBe(200);
    expect(simetrico.status).toBe(200);
  });

  it("rejeita ES256 assinado por outra chave, sem acionar o provedor", async () => {
    const { jwks } = await makeEs256Setup();
    const intruso = await makeEs256Setup();
    const provider = createFakeProvider({ respondWith: STATEMENT_JSON });
    const app = makeApp(provider, createKeyResolver({ jwks }));

    const response = await app.fetch(statementRequest(await intruso.sign()));

    expect(response.status).toBe(401);
    expect(provider.calls).toHaveLength(0);
  });

  it("rejeita token assimétrico quando só há segredo HS256 configurado", async () => {
    const { sign } = await makeEs256Setup();
    const provider = createFakeProvider({ respondWith: STATEMENT_JSON });
    const app = makeApp(provider, createKeyResolver({ jwtSecret: JWT_SECRET }));

    const response = await app.fetch(statementRequest(await sign()));

    expect(response.status).toBe(401);
    expect(provider.calls).toHaveLength(0);
  });

  it("falha ao montar o resolvedor sem chave nenhuma", () => {
    expect(() => createKeyResolver({})).toThrow(/SUPABASE_URL|SUPABASE_JWT_SECRET/);
  });
});

describe("proteções de abuso", () => {
  const chatBody = {
    question: "Como economizar?",
    context: { totalSpent: 100, monthlyGoal: 1000, percentageUsed: 10 },
  };

  it("recusa a anon key e a service_role: só usuário logado chama IA", async () => {
    const provider = createFakeProvider({ respondWith: STATEMENT_JSON });
    const app = makeApp(provider);
    for (const role of ["anon", "service_role"]) {
      const response = await app.fetch(statementRequest(await makeToken({ role })));
      expect(response.status).toBe(401);
    }
    expect(provider.calls).toHaveLength(0);
  });

  it("limita chamadas por usuário e devolve 429 com Retry-After", async () => {
    const provider = createFakeProvider({ respondWith: "Resposta" });
    const app = makeApp(provider, undefined, {
      rateLimits: { chat: { limit: 2, windowMs: 60_000 } },
    });
    const token = await makeToken();

    expect((await app.fetch(post("/v1/chat", chatBody, token))).status).toBe(200);
    expect((await app.fetch(post("/v1/chat", chatBody, token))).status).toBe(200);
    const blocked = await app.fetch(post("/v1/chat", chatBody, token));

    expect(blocked.status).toBe(429);
    expect(blocked.headers.get("Retry-After")).toBe("60");
    expect(provider.calls).toHaveLength(2);

    // Outro usuário não é afetado pela cota do primeiro.
    const other = await makeToken({ sub: "user-456" });
    expect((await app.fetch(post("/v1/chat", chatBody, other))).status).toBe(200);
  });

  it("recusa corpo grande demais antes de ler o JSON", async () => {
    const provider = createFakeProvider({ respondWith: STATEMENT_JSON });
    const huge = "A".repeat(12 * 1024 * 1024);
    const response = await makeApp(provider).fetch(
      post("/v1/statement", { mimeType: "application/pdf", data: huge }, await makeToken()),
    );
    expect(response.status).toBe(413);
    expect(provider.calls).toHaveLength(0);
  });

  it("recusa pergunta acima do teto", async () => {
    const provider = createFakeProvider({ respondWith: "Resposta" });
    const response = await makeApp(provider).fetch(
      post("/v1/chat", { ...chatBody, question: "x".repeat(4_001) }, await makeToken()),
    );
    expect(response.status).toBe(400);
    expect(provider.calls).toHaveLength(0);
  });

  it("envia cabeçalhos de segurança", async () => {
    const provider = createFakeProvider({ respondWith: STATEMENT_JSON });
    const response = await makeApp(provider).fetch(new Request("http://localhost/health"));
    expect(response.headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(response.headers.get("Content-Security-Policy")).toContain("default-src 'none'");
  });
});
