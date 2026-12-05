import { LegalDocument, type LegalSection } from "@/components/LegalDocument";
import { LEGAL } from "@/content/legal";

const mail = <a className="underline text-foreground" href={`mailto:${LEGAL.contactEmail}`}>{LEGAL.contactEmail}</a>;

const sections: LegalSection[] = [
  {
    title: "Quem cuida dos seus dados",
    body: (
      <p>
        O Entenda seus Gastos está em fase de teste e é mantido por {LEGAL.controller}, responsável
        (controlador) pelos seus dados. Para qualquer assunto de privacidade, escreva para {mail}.
      </p>
    ),
  },
  {
    title: "Que dados guardamos",
    body: (
      <>
        <ul className="list-disc pl-5 space-y-1">
          <li><strong>Cadastro:</strong> e-mail e, se você informar, seu nome.</li>
          <li><strong>Gastos e entradas:</strong> as linhas dos extratos e faturas que você importa (data, descrição, valor, categoria, parcela) e a conta bancária a que pertencem.</li>
          <li><strong>Regras que você ensina:</strong> quando você troca a categoria de um estabelecimento, guardamos essa escolha para as próximas importações.</li>
          <li><strong>Conversas com a educadora:</strong> suas perguntas e as respostas.</li>
        </ul>
        <p>
          <strong>O arquivo do extrato não é guardado.</strong> Ele é lido no momento da importação e
          descartado; ficam só as linhas que você confirmar.
        </p>
      </>
    ),
  },
  {
    title: "Para que usamos",
    body: (
      <p>
        Para organizar seus gastos por ciclo, mostrar o resumo e permitir que a educadora explique seus
        números. Não usamos seus dados para publicidade, não vendemos e não montamos perfil para terceiros.
      </p>
    ),
  },
  {
    title: "O que vai para a inteligência artificial",
    body: (
      <ul className="list-disc pl-5 space-y-1">
        <li><strong>Importação:</strong> o extrato é lido nos nossos servidores. Só quando o layout do banco não é reconhecido o texto vai para a IA, depois de removermos CPF, agência, conta, cartão, e-mail e telefone. Se o PDF for uma imagem escaneada, ele pode ser enviado inteiro.</li>
        <li><strong>Educadora e resumo do ciclo:</strong> a IA recebe totais, categorias, seus gastos mais recentes (estabelecimento e valor) e a conversa. Seu nome não é enviado.</li>
        <li><strong>Fornecedor:</strong> {LEGAL.aiProvider}. Nesse plano o Google não usa o conteúdo para treinar modelos.</li>
      </ul>
    ),
  },
  {
    title: "Onde os dados ficam",
    body: (
      <p>
        O banco de dados e o login ficam no Supabase, em servidores nos Estados Unidos; o site, na Vercel;
        o processamento de IA, no Google, também nos Estados Unidos. Isso é uma transferência internacional
        de dados (LGPD, art. 33), feita com base nas cláusulas contratuais desses fornecedores.
      </p>
    ),
  },
  {
    title: "Por quanto tempo",
    body: (
      <p>
        Enquanto sua conta existir. Ao excluir a conta, apagamos na hora gastos, entradas, contas,
        categorias, regras e conversas. Cópias de segurança automáticas dos fornecedores são substituídas
        no ciclo normal delas.
      </p>
    ),
  },
  {
    title: "Seus direitos",
    body: (
      <>
        <p>Pela LGPD (art. 18), você pode:</p>
        <ul className="list-disc pl-5 space-y-1">
          <li><strong>Ver e corrigir:</strong> tudo aparece no app e pode ser editado.</li>
          <li><strong>Apagar:</strong> em Ajustes › Excluir minha conta. Não dá para desfazer.</li>
          <li><strong>Receber uma cópia dos seus dados:</strong> peça por {mail}; respondemos em até 15 dias.</li>
          <li><strong>Saber com quem compartilhamos e revogar consentimento:</strong> também por {mail}.</li>
        </ul>
      </>
    ),
  },
  {
    title: "Cookies",
    body: <p>Só o necessário para manter você conectado. Não usamos cookies de publicidade.</p>,
  },
  {
    title: "Mudanças nesta política",
    body: (
      <p>
        Quando uma mudança afetar o que fazemos com seus dados, avisamos no app com pelo menos 15 dias de
        antecedência. Se o app passar a ser operado por uma empresa, você será avisado antes.
      </p>
    ),
  },
];

export default function Privacy() {
  return (
    <LegalDocument
      title="Política de privacidade"
      updatedAt={LEGAL.updatedAt}
      summary="você importa seus extratos e faturas para entender seus gastos. Usamos esses dados só para isso. Não vendemos, não usamos para publicidade e você pode apagar tudo quando quiser."
      sections={sections}
    />
  );
}
