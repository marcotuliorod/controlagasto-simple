import { describe, it, expect } from "vitest";
import { formatDateBR, parseDateOnly, todayISO, formatPaymentMethod } from "./formatters";
import { formatBRL } from "./currencyUtils";
import { getAuthErrorMessage } from "./errorUtils";

describe("formatDateBR / parseDateOnly", () => {
  it("lê YYYY-MM-DD como data local, sem perder um dia pelo fuso", () => {
    const d = parseDateOnly("2026-12-05");
    expect(d.getFullYear()).toBe(2026);
    expect(d.getMonth()).toBe(11);
    expect(d.getDate()).toBe(5);
    expect(formatDateBR("2026-12-05")).toBe("05/12/2026");
  });

  it("devolve vazio para valor ausente", () => {
    expect(formatDateBR("")).toBe("");
  });
});

describe("todayISO", () => {
  it("usa o dia local, não o dia em UTC", () => {
    // 22h do dia 4 no horário local: toISOString() poderia dar dia 5 em UTC-3.
    expect(todayISO(new Date(2026, 11, 4, 22, 30))).toBe("2026-12-04");
  });
});

describe("formatBRL", () => {
  it("formata no padrão brasileiro com símbolo", () => {
    expect(formatBRL(1234.5)).toBe("R$ 1.234,50");
    expect(formatBRL(5000)).toBe("R$ 5.000,00");
    expect(formatBRL("181.32")).toBe("R$ 181,32");
  });

  it("trata nulo e NaN como zero", () => {
    expect(formatBRL(null)).toBe("R$ 0,00");
    expect(formatBRL(Number.NaN)).toBe("R$ 0,00");
  });
});

describe("formatPaymentMethod", () => {
  it("traduz os códigos gravados pela importação", () => {
    expect(formatPaymentMethod("credit_card")).toBe("Cartão de crédito");
    expect(formatPaymentMethod("debit_card")).toBe("Cartão de débito");
    expect(formatPaymentMethod("pix")).toBe("PIX");
  });

  it("mantém rótulos que já estão em português", () => {
    expect(formatPaymentMethod("Crédito")).toBe("Crédito");
    expect(formatPaymentMethod(null)).toBe("");
  });
});

describe("getAuthErrorMessage", () => {
  it("traduz credenciais inválidas", () => {
    expect(getAuthErrorMessage(new Error("Invalid login credentials"), "x")).toBe(
      "E-mail ou senha incorretos.",
    );
  });

  it("traduz e-mail já cadastrado", () => {
    expect(getAuthErrorMessage(new Error("User already registered"), "x")).toMatch(/Já existe uma conta/);
  });

  it("não deixa inglês desconhecido chegar ao usuário", () => {
    expect(getAuthErrorMessage(new Error("Something failed in the server"), "Falhou.")).toBe("Falhou.");
  });

  it("mantém mensagem que já está em português", () => {
    expect(getAuthErrorMessage(new Error("Usuário não autenticado"), "x")).toBe("Usuário não autenticado");
  });
});
