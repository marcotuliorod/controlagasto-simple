import { describe, it, expect } from "vitest";
import { RateLimiter } from "./rateLimit.ts";

describe("RateLimiter", () => {
  it("permite até o limite e bloqueia a chamada seguinte", () => {
    const limiter = new RateLimiter({ limit: 2, windowMs: 60_000 }, () => 0);
    expect(limiter.check("u1").allowed).toBe(true);
    expect(limiter.check("u1").allowed).toBe(true);
    const blocked = limiter.check("u1");
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSeconds).toBe(60);
  });

  it("conta cada usuário separadamente", () => {
    const limiter = new RateLimiter({ limit: 1, windowMs: 60_000 }, () => 0);
    expect(limiter.check("u1").allowed).toBe(true);
    expect(limiter.check("u2").allowed).toBe(true);
    expect(limiter.check("u1").allowed).toBe(false);
  });

  it("reabre a janela depois que ela expira", () => {
    let now = 0;
    const limiter = new RateLimiter({ limit: 1, windowMs: 1_000 }, () => now);
    expect(limiter.check("u1").allowed).toBe(true);
    expect(limiter.check("u1").allowed).toBe(false);
    now = 1_000;
    expect(limiter.check("u1").allowed).toBe(true);
  });
});
