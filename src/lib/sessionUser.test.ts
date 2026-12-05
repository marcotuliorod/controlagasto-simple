import { describe, it, expect, vi, beforeEach } from "vitest";

const { getSession, getUser } = vi.hoisted(() => ({ getSession: vi.fn(), getUser: vi.fn() }));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: { auth: { getSession, getUser } },
}));

import { getSessionUser } from "./sessionUser";

describe("getSessionUser", () => {
  beforeEach(() => {
    getSession.mockReset();
    getUser.mockReset();
  });

  it("devolve o usuário da sessão local, no formato de getUser()", async () => {
    getSession.mockResolvedValue({ data: { session: { user: { id: "u1" } } } });

    const { data: { user } } = await getSessionUser();

    expect(user?.id).toBe("u1");
  });

  it("devolve null sem sessão", async () => {
    getSession.mockResolvedValue({ data: { session: null } });

    const { data: { user } } = await getSessionUser();

    expect(user).toBeNull();
  });

  it("não vai ao servidor de auth", async () => {
    getSession.mockResolvedValue({ data: { session: null } });

    await getSessionUser();

    expect(getUser).not.toHaveBeenCalled();
  });
});
