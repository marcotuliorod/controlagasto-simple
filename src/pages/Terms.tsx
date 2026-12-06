import { LegalDocument, type LegalSection } from "@/components/LegalDocument";
import { LEGAL } from "@/content/legal";

const sections: LegalSection[] = [
  {
    title: "1. O que é o app",
    body: (
      <p>
        Ferramenta gratuita, em fase de teste, para importar extratos e faturas e entender seus gastos com
        a ajuda de uma educadora financeira automática. É mantido por {LEGAL.controller}.
      </p>
    ),
  },
  {
    title: "2. Sua conta",
    body: <p>Use um e-mail seu e mantenha a senha em sigilo. Importe só extratos seus ou de quem autorizou.</p>,
  },
  {
    title: "3. A educadora não é consultoria",
    body: (
      <p>
        Ela explica conceitos e os seus números. Não recomenda investimentos, produtos ou instituições e
        não substitui um profissional certificado. Ela pode errar.
      </p>
    ),
  },
  {
    title: "4. Categorização automática",
    body: <p>O app sugere categorias e pode errar. Você pode corrigir, e o app aprende com a correção.</p>,
  },
  {
    title: "5. Disponibilidade",
    body: (
      <p>
        Por estar em teste, o app pode ficar fora do ar, mudar ou ter funções retiradas. Quando o limite
        mensal de uso da IA é atingido, a educadora e a leitura de alguns PDFs ficam indisponíveis até o
        mês seguinte.
      </p>
    ),
  },
  {
    title: "6. Responsabilidade",
    body: <p>Decisões financeiras são suas. Não respondemos por perdas decorrentes de decisões tomadas com base no app.</p>,
  },
  {
    title: "7. Privacidade",
    body: (
      <p>
        O que fazemos com seus dados está na <a className="underline text-foreground" href="/privacy">política de privacidade</a>.
      </p>
    ),
  },
  {
    title: "8. Encerramento",
    body: <p>Você pode excluir a conta a qualquer momento. Podemos encerrar contas usadas de forma abusiva, com aviso.</p>,
  },
  {
    title: "9. Mudanças nos termos",
    body: <p>Avisamos no app com 15 dias de antecedência.</p>,
  },
  {
    title: "10. Lei aplicável e contato",
    body: (
      <p>
        Valem as leis do Brasil, no foro do domicílio do usuário. Contato:{" "}
        <a className="underline text-foreground" href={`mailto:${LEGAL.contactEmail}`}>{LEGAL.contactEmail}</a>.
      </p>
    ),
  },
];

export default function Terms() {
  return (
    <LegalDocument
      title="Termos de uso"
      updatedAt={LEGAL.updatedAt}
      summary="o app organiza seus gastos e explica o que eles mostram. Ele não é consultoria financeira, pode errar na categorização e está em fase de teste."
      sections={sections}
    />
  );
}
