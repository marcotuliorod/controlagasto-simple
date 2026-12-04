import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import type { InsightsResponse } from "@/hooks/useInsights";

// O hook real importa o cliente do Supabase, que quebra sem .env (como no CI).
const useInsightsMock = vi.fn();
vi.mock("@/hooks/useInsights", () => ({
  useInsights: () => useInsightsMock(),
}));

import { InsightsCard } from "./InsightsCard";

const respondWith = (data: InsightsResponse) =>
  useInsightsMock.mockReturnValue({
    data,
    isLoading: false,
    error: null,
    refetch: vi.fn(),
    dataUpdatedAt: 0,
  });

describe("InsightsCard", () => {
  beforeEach(() => useInsightsMock.mockReset());

  it("apresenta como IA quando o modelo respondeu", () => {
    respondWith({
      insights: [{ type: "tip", message: "Corte delivery" }],
      fallback: false,
    });
    render(<InsightsCard />);

    expect(screen.getByText("IA")).toBeTruthy();
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("avisa quando os insights vieram do cálculo local", () => {
    respondWith({
      insights: [{ type: "info", message: "Você gastou R$ 100,00 em dezembro." }],
      fallback: true,
    });
    render(<InsightsCard />);

    expect(screen.queryByText("IA")).toBeNull();
    expect(screen.getByText("Automático")).toBeTruthy();
    expect(screen.getByRole("status").textContent).toMatch(/A IA não respondeu agora/);
  });

  it("trata resposta sem o campo fallback (edge function antiga) como IA", () => {
    respondWith({ insights: [{ type: "positive", message: "Dentro da meta" }] });
    render(<InsightsCard />);

    expect(screen.getByText("IA")).toBeTruthy();
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("mostra um ícone para insight do tipo info, em vez de deixar o espaço vazio", () => {
    respondWith({ insights: [{ type: "info", message: "Resumo" }], fallback: true });
    render(<InsightsCard />);

    const row = screen.getByText("Resumo").closest("div.flex.items-start");
    expect(row?.querySelector("svg")).not.toBeNull();
  });

  it("dá nome acessível ao botão de atualizar", () => {
    respondWith({ insights: [{ type: "tip", message: "x" }] });
    render(<InsightsCard />);

    expect(screen.getByRole("button", { name: "Atualizar insights" })).toBeTruthy();
  });
});
