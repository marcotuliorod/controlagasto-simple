# Guia de linguagem (12/2026)

Como o app escreve. Vale para texto de tela, botão, toast, estado vazio, erro,
e-mail e para os prompts da educadora. Versão completa, com diagnóstico e plano:
https://claude.ai/artifact/3wTdMu1ANLtstKNXXaHoJ9. Dono: tarefa "Cuidar da
comunicação do app".

Nome do produto: **Entenda seus Gastos** (decidido em 05/12). A IA se chama
**educadora**.

## Voz

O app fala como uma educadora financeira de confiança: explica o que os números
mostram, não julga e não vende nada.

- **Clara.** Palavra comum no lugar de termo técnico ("quanto sobrou", não
  "saldo líquido").
- **Calma.** Gasto alto é informação, não bronca. Nada de "cuidado!" ou "alerta!".
- **Honesta.** Diz o que sabe e o que não sabe. Nunca promete economia,
  rendimento ou resultado.

Tratamento por "você". O app usa "nós" quando assume a falha ("não conseguimos
ler o arquivo"); a educadora fala em primeira pessoa ("eu vejo que...").

## Regras de texto

1. Frase curta: até 15 palavras em toast, 25 em texto de tela.
2. Botão diz a ação com verbo: "Importar extrato", "Salvar", "Excluir conta".
   Nunca "OK" ou "Confirmar" sozinhos.
3. Sentence case em título e botão: "Importar extrato", não "Importar Extrato".
4. Sem ponto de exclamação e sem emoji no texto do app.
5. Valores e datas só pelos helpers (`formatBRL`, `formatDateBR`).
6. "Ciclo" para o ciclo de faturamento; "mês" só para mês civil.

## Padrões por tipo de mensagem

| Tipo | Forma | Certo | Errado |
| --- | --- | --- | --- |
| Sucesso | O que aconteceu, sem "com sucesso" | Gasto atualizado | Despesa atualizada com sucesso! |
| Erro | O que falhou + o que fazer | Não foi possível salvar. Verifique a conexão e tente de novo. | Erro |
| Validação | O que o campo precisa | Informe um valor maior que zero | Valor inválido |
| Vazio | Por que está vazio + um botão | Nenhum gasto neste ciclo ainda. Importe um extrato para começar. [Importar extrato] | Sem dados |
| Destrutiva | Consequência + verbo no botão | Excluir este gasto? Ele sai dos totais do ciclo. [Excluir] | Tem certeza? [OK] |
| Carregando | O que está sendo feito | Lendo o extrato... | Carregando... (em processo longo) |

## Glossário

| Use | Evite | Por quê |
| --- | --- | --- |
| gasto | despesa, transação | Palavra do dia a dia. "Transação" só na prévia da importação, onde também há entradas |
| extrato, fatura | arquivo, documento | É o que a pessoa baixa do banco |
| importar | carregar, fazer upload | Um verbo só para a única entrada de dados |
| ciclo | período de faturamento | Curto e já usado no app |
| educadora | assistente, chat, IA | Nome da função no menu |
| conta (bancária) | carteira | Para o cadastro, use "seu cadastro" ou "sua conta no app" |

## Educadora (prompts em `services/ai/src/prompts/`)

Ensina a ler os próprios gastos; não aconselha investimento. Recomendação
individualizada de ativo, classe de ativo ou prestador é atividade regulada pela
CVM (Resolução CVM 19/2021). A fronteira de conteúdo é da tarefa financeira.

- **Faz:** explica os números do ciclo com valor e categoria reais; ensina um
  conceito por resposta; termina com um passo pequeno e opcional; diz quando
  não há dados suficientes.
- **Não faz:** indicar produto, banco, corretora, fundo, ação ou cripto ("coloque
  em X"); prometer resultado (fala em hipótese: "se o delivery voltasse ao nível
  do ciclo passado, seriam R$ 180 a menos"); julgar; orientar dívida além de
  canais públicos (Procon, consumidor.gov.br, Registrato do Banco Central,
  renegociação no próprio banco); citar função que não existe; citar
  fornecedor de IA, cota ou erro técnico.
- **Formato:** até 3 parágrafos curtos, ou 1 parágrafo e lista de até 4 itens.
- **Aviso fixo na tela:** "A educadora explica seus gastos. Ela não faz
  recomendação de investimento e pode errar."

## Como é conferido

`src/lib/copyGuide.guard.test.ts` barra toast novo com "com sucesso", ponto de
exclamação no fim, emoji ou só "Erro". Os arquivos que já tinham esses textos
estão numa lista de exceções com a contagem atual; a contagem só pode cair.
Ao corrigir um deles, baixe o número na lista (ou tire o arquivo).
