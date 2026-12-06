import type { ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

export interface LegalSection {
  title: string;
  body: ReactNode;
}

interface LegalDocumentProps {
  title: string;
  updatedAt: string;
  summary: string;
  sections: LegalSection[];
}

/** Página de texto legal (privacidade, termos): resumo em linguagem comum e seções. */
export function LegalDocument({ title, updatedAt, summary, sections }: LegalDocumentProps) {
  const navigate = useNavigate();

  return (
    <div className="min-h-screen p-4">
      <div className="max-w-3xl mx-auto space-y-6">
        <div className="flex items-center gap-4">
          <Button variant="ghost" size="icon" onClick={() => navigate(-1)} aria-label="Voltar">
            <ArrowLeft className="h-5 w-5" />
          </Button>
          <h1 className="text-3xl font-bold">{title}</h1>
        </div>

        <Card className="p-6 space-y-6">
          <p className="text-sm text-muted-foreground">Última atualização: {updatedAt}</p>
          <p className="font-medium">
            <span className="font-semibold">Em resumo: </span>
            {summary}
          </p>
          {sections.map((section) => (
            <section key={section.title} className="space-y-2">
              <h2 className="text-xl font-semibold">{section.title}</h2>
              <div className="text-muted-foreground space-y-2">{section.body}</div>
            </section>
          ))}
        </Card>
      </div>
    </div>
  );
}
