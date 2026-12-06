import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import Privacy from "./Privacy";
import Terms from "./Terms";
import { LEGAL } from "@/content/legal";

const renderPage = (ui: React.ReactElement) => render(<MemoryRouter>{ui}</MemoryRouter>);

describe("política de privacidade", () => {
  it("diz quem é o controlador, o contato, o fornecedor de IA e a transferência internacional", () => {
    const { container } = renderPage(<Privacy />);
    const text = container.textContent ?? "";
    expect(text).toContain(LEGAL.controller);
    expect(text).toContain(LEGAL.contactEmail);
    expect(text).toContain("Gemini");
    expect(text).toContain("art. 33");
    expect(text).toContain("O arquivo do extrato não é guardado");
  });

  it("não descreve funções que saíram do app", () => {
    const { container } = renderPage(<Privacy />);
    expect(container.textContent).not.toMatch(/cupo(m|ns) fisca|alertas sobre suas metas|não são armazenadas pelo provedor/i);
  });
});

describe("termos de uso", () => {
  it("diz que a educadora não é consultoria e traz o contato", () => {
    renderPage(<Terms />);
    expect(screen.getByText("3. A educadora não é consultoria")).toBeTruthy();
    expect(screen.getByText(LEGAL.contactEmail)).toBeTruthy();
  });
});

describe("data de atualização", () => {
  it("é fixa, nunca a data de hoje", () => {
    expect(LEGAL.updatedAt).toMatch(/^\d{2}\/\d{2}\/\d{4}$/);
    for (const file of ["src/pages/Privacy.tsx", "src/pages/Terms.tsx", "src/components/LegalDocument.tsx"]) {
      expect(readFileSync(resolve(process.cwd(), file), "utf8")).not.toMatch(/new Date\(/);
    }
  });
});
