import { describe, it, expect, vi, afterEach } from "vitest";
import { createFallbackProvider } from "./fallback.ts";
import { createFakeProvider } from "./fake.ts";
import { AIError } from "../shared/errors.ts";
import type { CompletionRequest } from "./types.ts";

const request: CompletionRequest = {
  messages: [{ role: "user", parts: [{ type: "text", text: "oi" }] }],
};

afterEach(() => vi.restoreAllMocks());

describe("createFallbackProvider", () => {
  it("usa só o principal quando ele responde", async () => {
    const primary = createFakeProvider({ respondWith: "principal" });
    const reserve = createFakeProvider({ respondWith: "reserva" });

    const result = await createFallbackProvider(primary, reserve).complete(request);

    expect(result.text).toBe("principal");
    expect(reserve.calls).toHaveLength(0);
  });

  it.each([429, 503, 500])(
    "cai no reserva quando o principal responde %i, com o mesmo pedido",
    async (status) => {
      vi.spyOn(console, "warn").mockImplementation(() => {});
      const primary = createFakeProvider({
        respondWith: "",
        throws: AIError.fromHttpStatus(status),
      });
      const reserve = createFakeProvider({ respondWith: "reserva" });

      const result = await createFallbackProvider(primary, reserve).complete(request);

      expect(result.text).toBe("reserva");
      expect(reserve.calls).toEqual([request]);
    },
  );

  it.each([
    ["misconfigured", AIError.fromHttpStatus(404)],
    ["quota_exceeded", AIError.fromHttpStatus(402)],
    ["timeout", new AIError("timeout")],
    ["invalid_response", new AIError("invalid_response")],
  ])("não usa o reserva para %s: o erro do principal sobe", async (_kind, error) => {
    const primary = createFakeProvider({ respondWith: "", throws: error });
    const reserve = createFakeProvider({ respondWith: "reserva" });

    await expect(createFallbackProvider(primary, reserve).complete(request)).rejects.toBe(error);
    expect(reserve.calls).toHaveLength(0);
  });

  it("não chama o reserva se o pedido já foi abortado", async () => {
    const controller = new AbortController();
    controller.abort();
    const primary = createFakeProvider({ respondWith: "", throws: AIError.fromHttpStatus(503) });
    const reserve = createFakeProvider({ respondWith: "reserva" });

    await expect(
      createFallbackProvider(primary, reserve).complete({ ...request, signal: controller.signal }),
    ).rejects.toBeInstanceOf(AIError);
    expect(reserve.calls).toHaveLength(0);
  });

  it("propaga o erro do reserva quando os dois falham", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const primary = createFakeProvider({ respondWith: "", throws: AIError.fromHttpStatus(503) });
    const reserveError = AIError.fromHttpStatus(429);
    const reserve = createFakeProvider({ respondWith: "", throws: reserveError });

    await expect(createFallbackProvider(primary, reserve).complete(request)).rejects.toBe(
      reserveError,
    );
  });

  it("só anuncia uma capacidade que os dois têm", () => {
    const primary = createFakeProvider({ respondWith: "", supports: ["document", "vision"] });
    const reserve = createFakeProvider({ respondWith: "", supports: ["vision"] });
    const provider = createFallbackProvider(primary, reserve);

    expect(provider.supports("vision")).toBe(true);
    expect(provider.supports("document")).toBe(false);
  });

  it("registra a troca no log sem detalhe do erro", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const primary = createFakeProvider({
      respondWith: "",
      throws: AIError.fromHttpStatus(503, "corpo cru do provedor"),
    });
    const reserve = createFakeProvider({ respondWith: "ok" });

    await createFallbackProvider(primary, reserve).complete(request);

    const logged = JSON.parse(String(warn.mock.calls[0]?.[0]));
    expect(logged).toMatchObject({ event: "ai_fallback", from: "fake", to: "fake", kind: "overloaded" });
  });
});
