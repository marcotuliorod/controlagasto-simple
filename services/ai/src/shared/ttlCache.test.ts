import { describe, expect, it } from "vitest";
import { TTLCache } from "./ttlCache.ts";

describe("TTLCache", () => {
  it("devolve o valor dentro da validade e esquece depois", () => {
    let now = 0;
    const cache = new TTLCache<string>(10, () => now);

    cache.set("a", "x", 1_000);
    now = 999;
    expect(cache.get("a")).toBe("x");
    now = 1_000;
    expect(cache.get("a")).toBeUndefined();
  });

  it("descarta o mais antigo quando enche", () => {
    const cache = new TTLCache<number>(2);

    cache.set("a", 1, 60_000);
    cache.set("b", 2, 60_000);
    cache.set("c", 3, 60_000);

    expect(cache.get("a")).toBeUndefined();
    expect(cache.get("b")).toBe(2);
    expect(cache.get("c")).toBe(3);
    expect(cache.size).toBe(2);
  });
});
