import { describe, expect, it, vi } from "vitest";

vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));

import { toCsv } from "./dataExport";

describe("toCsv", () => {
  it("separa por ponto e vírgula e protege aspas, ; e quebra de linha", () => {
    expect(toCsv(["a", "b"], [["x;y", 'diz "oi"'], ["linha\nnova", null]])).toBe(
      'a;b\r\n"x;y";"diz ""oi"""\r\n"linha\nnova";',
    );
  });
});
