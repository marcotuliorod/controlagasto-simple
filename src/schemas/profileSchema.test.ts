import { describe, it, expect } from "vitest";
import { profileFormSchema, emailChangeSchema, goalsFormSchema } from "./profileSchema";

// Trava a migração para o zod 4: mesmas regras e mensagens de antes.
describe("profileSchema", () => {
  it("aceita nome válido e recusa vazio ou longo demais", () => {
    expect(profileFormSchema.parse({ name: "Ana" })).toEqual({ name: "Ana" });
    expect(profileFormSchema.safeParse({ name: "" }).success).toBe(false);
    expect(profileFormSchema.safeParse({ name: "x".repeat(81) }).success).toBe(false);
  });

  it("valida e-mail com a mensagem em português", () => {
    const r = emailChangeSchema.safeParse({ email: "nao-e-email" });
    expect(r.success).toBe(false);
    expect(r.error?.issues[0].message).toBe("E-mail inválido");
  });

  it("exige meses quando a propagação da meta está ligada", () => {
    const base = { defaultGoal: "1.000,00", currentMonthGoal: "500,00", billingCycleDay: 5 };
    expect(goalsFormSchema.safeParse({ ...base, propagateEnabled: false }).success).toBe(true);
    const r = goalsFormSchema.safeParse({ ...base, propagateEnabled: true });
    expect(r.success).toBe(false);
    expect(r.error?.issues[0].path).toEqual(["propagateMonths"]);
    expect(goalsFormSchema.safeParse({ ...base, defaultGoal: "0" }).success).toBe(false);
  });
});
