import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { LargeTitle, ListRow, ListSection, SegmentedControl, StatTile } from "./index";

describe("componentes iOS", () => {
  it("LargeTitle é o h1 da tela", () => {
    render(<LargeTitle title="Raio-X" subtitle="1 a 30 de novembro" />);
    expect(screen.getByRole("heading", { level: 1, name: "Raio-X" })).toBeTruthy();
    expect(screen.getByText("1 a 30 de novembro")).toBeTruthy();
  });

  it("ListRow com destino vira link com seta; sem destino, linha estática", () => {
    render(
      <MemoryRouter>
        <ListSection header="Ciclo" footer="Rodapé">
          <ListRow title="Dia de fechamento" value="1" to="/settings" />
          <ListRow title="Limite" value="R$ 5.000,00" />
        </ListSection>
      </MemoryRouter>,
    );
    expect(screen.getByRole("link", { name: /Dia de fechamento/ }).getAttribute("href")).toBe("/settings");
    expect(screen.queryByRole("link", { name: /Limite/ })).toBeNull();
    expect(screen.getByRole("heading", { level: 2, name: "Ciclo" })).toBeTruthy();
  });

  it("SegmentedControl marca a opção atual e avisa a troca", () => {
    const onChange = vi.fn();
    render(
      <SegmentedControl
        label="Ciclo"
        value="atual"
        onChange={onChange}
        options={[
          { value: "atual", label: "Este ciclo" },
          { value: "anterior", label: "Anterior" },
        ]}
      />,
    );
    expect(screen.getByRole("tab", { name: "Este ciclo" }).getAttribute("aria-selected")).toBe("true");
    fireEvent.click(screen.getByRole("tab", { name: "Anterior" }));
    expect(onChange).toHaveBeenCalledWith("anterior");
  });

  it("StatTile mostra rótulo e valor", () => {
    render(<StatTile label="Sobrou" value="R$ 815,30" tone="positive" />);
    expect(screen.getByText("R$ 815,30").className).toContain("text-success");
  });
});
