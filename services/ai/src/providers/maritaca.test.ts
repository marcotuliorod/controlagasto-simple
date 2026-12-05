import { describe, it, expect, vi, afterEach } from "vitest";
import { createMaritacaProvider, stripFence } from "./maritaca.ts";
import { AIError } from "../shared/errors.ts";

afterEach(() => vi.unstubAllGlobals());

function mockFetch(status: number, body: unknown, headers: Record<string, string> = {}) {
  const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) =>
    new Response(typeof body === "string" ? body : JSON.stringify(body), { status, headers }),
  );
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

function sentBody(fetchMock: ReturnType<typeof mockFetch>) {
  const init = fetchMock.mock.calls[0]![1]!;
  return JSON.parse(init.body as string);
}

const ok = (content: string, finish = "stop") => ({
  choices: [{ message: { content }, finish_reason: finish }],
  usage: { prompt_tokens: 12, completion_tokens: 5 },
});

describe("maritaca provider", () => {
  it("manda chat completions com system, bearer e modelo", async () => {
    const fetchMock = mockFetch(200, ok("Olá"));
    const provider = createMaritacaProvider({ apiKey: "k", model: "sabiazinho-4-br-sp" });

    const result = await provider.complete({
      system: "Você é a educadora.",
      messages: [{ role: "user", parts: [{ type: "text", text: "Oi" }] }],
      temperature: 0.2,
      maxOutputTokens: 300,
    });

    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("https://chat.maritaca.ai/api/chat/completions");
    expect((init!.headers as Record<string, string>)["Authorization"]).toBe("Bearer k");
    expect(sentBody(fetchMock)).toEqual({
      model: "sabiazinho-4-br-sp",
      messages: [
        { role: "system", content: "Você é a educadora." },
        { role: "user", content: "Oi" },
      ],
      temperature: 0.2,
      max_tokens: 300,
    });
    expect(result).toEqual({ text: "Olá", usage: { inputTokens: 12, outputTokens: 5 } });
    expect(provider.name).toBe("maritaca:sabiazinho-4-br-sp");
  });

  it("com schema, pede json_schema, repete o schema no system e devolve parsed", async () => {
    const fetchMock = mockFetch(200, ok('```json\n{"insights":[]}\n```'));
    const schema = { type: "object", properties: { insights: { type: "array" } } };

    const result = await createMaritacaProvider({ apiKey: "k" }).complete({
      system: "Base.",
      messages: [{ role: "user", parts: [{ type: "text", text: "x" }] }],
      schema,
    });

    const body = sentBody(fetchMock);
    expect(body.response_format).toEqual({
      type: "json_schema",
      json_schema: { name: "resposta", schema },
    });
    expect(body.messages[0].content).toContain("Base.");
    expect(body.messages[0].content).toContain(JSON.stringify(schema));
    expect(result.parsed).toEqual({ insights: [] });
  });

  it("jsonMode prompt não manda response_format", async () => {
    const fetchMock = mockFetch(200, ok("{}"));
    await createMaritacaProvider({ apiKey: "k", jsonMode: "prompt" }).complete({
      messages: [{ role: "user", parts: [{ type: "text", text: "x" }] }],
      schema: { type: "object" },
    });
    expect(sentBody(fetchMock).response_format).toBeUndefined();
  });

  it("não lê documento nem imagem", () => {
    const provider = createMaritacaProvider({ apiKey: "k" });
    expect(provider.supports("document")).toBe(false);
    expect(provider.supports("vision")).toBe(false);
    expect(provider.supports("structuredOutput")).toBe(true);
  });

  it("recusa parte que não é texto sem chamar a rede", async () => {
    const fetchMock = mockFetch(200, ok("x"));
    await expect(
      createMaritacaProvider({ apiKey: "k" }).complete({
        messages: [
          { role: "user", parts: [{ type: "document", mimeType: "application/pdf", data: "AA" }] },
        ],
      }),
    ).rejects.toMatchObject({ kind: "unsupported" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("mapeia HTTP de erro para a taxonomia", async () => {
    mockFetch(429, "slow down", { "retry-after": "7" });
    const error = await createMaritacaProvider({ apiKey: "k" })
      .complete({ messages: [{ role: "user", parts: [{ type: "text", text: "x" }] }] })
      .catch((e) => e);
    expect(error).toBeInstanceOf(AIError);
    expect(error.kind).toBe("rate_limited");
    expect(error.retryAfterMs).toBe(7000);

    mockFetch(401, "bad key");
    await expect(
      createMaritacaProvider({ apiKey: "k" }).complete({
        messages: [{ role: "user", parts: [{ type: "text", text: "x" }] }],
      }),
    ).rejects.toMatchObject({ kind: "misconfigured" });
  });

  it("resposta truncada e JSON inválido viram invalid_response", async () => {
    mockFetch(200, ok("meia resp", "length"));
    await expect(
      createMaritacaProvider({ apiKey: "k" }).complete({
        messages: [{ role: "user", parts: [{ type: "text", text: "x" }] }],
      }),
    ).rejects.toMatchObject({ kind: "invalid_response" });

    mockFetch(200, ok("não é json"));
    await expect(
      createMaritacaProvider({ apiKey: "k" }).complete({
        messages: [{ role: "user", parts: [{ type: "text", text: "x" }] }],
        schema: { type: "object" },
      }),
    ).rejects.toMatchObject({ kind: "invalid_response" });
  });

  it("stripFence só tira cerca externa", () => {
    expect(stripFence('```json\n{"a":1}\n```')).toBe('{"a":1}');
    expect(stripFence('  {"a":1} ')).toBe('{"a":1}');
  });
});
