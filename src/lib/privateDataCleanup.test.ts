import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { QueryClient } from "@tanstack/react-query";
import {
  clearPrivateDataOnSignOut,
  purgePrivateCaches,
  PRIVATE_CACHE_NAMES,
} from "./privateDataCleanup";

function fakeAuth() {
  let listener: (event: string, session: unknown) => void = () => {};
  return {
    onAuthStateChange: vi.fn((cb: (event: string, session: unknown) => void) => {
      listener = cb;
      return { data: { subscription: { unsubscribe: vi.fn() } } };
    }),
    emit: (event: string) => listener(event, null),
  };
}

describe("privateDataCleanup", () => {
  const deleteSpy = vi.fn().mockResolvedValue(true);

  beforeEach(() => {
    vi.stubGlobal("caches", { delete: deleteSpy });
    deleteSpy.mockClear();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("apaga os caches privados do service worker", async () => {
    await purgePrivateCaches();
    expect(deleteSpy.mock.calls.map((c) => c[0])).toEqual([...PRIVATE_CACHE_NAMES]);
  });

  it("não quebra sem Cache Storage (navegador antigo, teste, SSR)", async () => {
    vi.stubGlobal("caches", undefined);
    await expect(purgePrivateCaches()).resolves.toBeUndefined();
  });

  it("limpa o cache do React Query e o Cache Storage no SIGNED_OUT", () => {
    const queryClient = new QueryClient();
    queryClient.setQueryData(["expenses", {}], [{ id: "de-outra-conta" }]);
    const auth = fakeAuth();

    clearPrivateDataOnSignOut(auth, queryClient);
    auth.emit("SIGNED_OUT");

    expect(queryClient.getQueryData(["expenses", {}])).toBeUndefined();
    expect(deleteSpy).toHaveBeenCalledTimes(PRIVATE_CACHE_NAMES.length);
  });

  it("não mexe em nada em outros eventos de sessão", () => {
    const queryClient = new QueryClient();
    queryClient.setQueryData(["expenses", {}], [{ id: "1" }]);
    const auth = fakeAuth();

    clearPrivateDataOnSignOut(auth, queryClient);
    auth.emit("TOKEN_REFRESHED");
    auth.emit("SIGNED_IN");

    expect(queryClient.getQueryData(["expenses", {}])).toEqual([{ id: "1" }]);
    expect(deleteSpy).not.toHaveBeenCalled();
  });
});
