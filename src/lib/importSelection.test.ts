import { describe, expect, it } from "vitest";
import {
  importLabel,
  isCardBill,
  markRefunds,
  merchantKey,
  movementKind,
  selectedByDefault,
  splitSelected,
} from "./importSelection";
import type { ClassifiedTransaction } from "@/hooks/useImportTransactions";

const tx = (over: Partial<ClassifiedTransaction>): ClassifiedTransaction => ({
  date: "2026-11-01",
  description: "X",
  merchant: "X",
  amount: 10,
  type: "debit",
  isDuplicate: false,
  ...over,
});

describe("importSelection", () => {
  it("marca gasto e entrada por padrão; nunca duplicata, transferência ou fatura", () => {
    expect(selectedByDefault(tx({ classification: "expense" }))).toBe(true);
    expect(selectedByDefault(tx({ classification: "income" }))).toBe(true);
    expect(selectedByDefault(tx({ classification: "investment" }))).toBe(true);
    expect(selectedByDefault(tx({ classification: "expense", isDuplicate: true }))).toBe(false);
    expect(selectedByDefault(tx({ classification: "transfer" }))).toBe(false);
    expect(selectedByDefault(tx({ classification: "card_payment" }))).toBe(false);
  });

  it("separa o que vira gasto do que vira entrada", () => {
    const { expenses, movements } = splitSelected([
      tx({ classification: "expense", selected: true }),
      tx({ classification: "expense", selected: false }),
      tx({ classification: "income", selected: true }),
      tx({ classification: "card_payment", selected: true }),
    ]);
    expect(expenses).toHaveLength(1);
    expect(movements).toHaveLength(1);
    expect(movementKind(movements[0])).toBe("income");
  });

  it("aporte, resgate, rendimento e estorno viram movimento com o kind certo", () => {
    for (const kind of ["investment", "redemption", "yield", "refund"] as const) {
      expect(movementKind(tx({ classification: kind }))).toBe(kind);
      expect(selectedByDefault(tx({ classification: kind }))).toBe(true);
    }
    expect(movementKind(tx({ classification: "government" }))).toBeNull();
    expect(movementKind(tx({ classification: "ignore" }))).toBeNull();
  });

  it("rótulo do botão no singular e no plural", () => {
    expect(importLabel(2, 1)).toBe("2 gastos e 1 entrada");
    expect(importLabel(1, 0)).toBe("1 gasto");
    expect(importLabel(0, 3)).toBe("3 entradas");
  });

  it("merchantKey normaliza igual à function", () => {
    expect(merchantKey("  Padaria   Pão ")).toBe("padaria pão");
  });

  it("reconhece fatura pelo nome, pela conta ou pelo pagamento como crédito", () => {
    expect(isCardBill("fatura-nov.csv", [])).toBe(true);
    expect(isCardBill("extrato.csv", [], "credit_card")).toBe(true);
    expect(isCardBill("Nubank_2026-12.pdf", [tx({ classification: "card_payment", type: "credit" })])).toBe(true);
    expect(isCardBill("extrato.csv", [tx({ classification: "card_payment", type: "debit" })])).toBe(false);
  });

  it("na fatura, estorno casado anula a compra e estorno avulso abate o gasto", () => {
    const rows = [
      tx({ originalRow: 1, merchant: "Loja Azul", amount: 80, classification: "expense" }),
      tx({ originalRow: 2, merchant: "Loja Azul", amount: 80, type: "credit", classification: "income" }),
      tx({ originalRow: 3, merchant: "Cinema", amount: 30, type: "credit", classification: "income" }),
    ];
    const out = markRefunds(rows, true);
    expect(out[0].refundPair).toBe(2);
    expect(out[1]).toMatchObject({ refund: true, refundPair: 1 });
    expect(out[2]).toMatchObject({ refund: true });
    expect(out[2].refundPair).toBeUndefined();
    expect(out.map(selectedByDefault)).toEqual([false, false, true]);
    expect(movementKind(out[2])).toBe("refund");
    // Fora da fatura, crédito continua renda.
    expect(markRefunds(rows, false)[1].refund).toBeUndefined();
  });
});
