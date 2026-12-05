import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import BottomNav from "./BottomNav";

describe("BottomNav", () => {
  it("tem os 4 destinos do produto, com nome acessível e rota", () => {
    render(
      <MemoryRouter initialEntries={["/dashboard"]}>
        <BottomNav />
      </MemoryRouter>,
    );

    const nav = screen.getByRole("navigation", { name: "Navegação principal" });
    const links = Array.from(nav.querySelectorAll("a")).map((a) => [a.getAttribute("aria-label"), a.getAttribute("href")]);

    expect(links).toEqual([
      ["Início", "/dashboard"],
      ["Importar", "/import-transactions"],
      ["Despesas", "/expenses"],
      ["Educadora", "/chat"],
    ]);
  });

  it("marca a aba atual e carrega o gancho da cápsula flutuante", () => {
    render(
      <MemoryRouter initialEntries={["/chat"]}>
        <BottomNav />
      </MemoryRouter>,
    );

    expect(screen.getByRole("link", { name: "Educadora" }).getAttribute("aria-current")).toBe("page");
    const nav = screen.getByRole("navigation", { name: "Navegação principal" });
    expect(nav.classList.contains("app-bottom-nav")).toBe(true);
    expect(nav.classList.contains("glass-strong")).toBe(true);
  });
});
