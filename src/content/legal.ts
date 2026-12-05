/**
 * Dados compartilhados pela política de privacidade e pelos termos.
 * Mude aqui quando o controlador, o contato ou o fornecedor mudarem — e avise
 * os usuários com 15 dias de antecedência (docs/guia-de-linguagem.md).
 */
export const LEGAL = {
  /** Data fixa da última revisão. Nunca new Date(): a página pareceria sempre recém-alterada. */
  updatedAt: "05/12/2026",
  controller: "Marco Túlio, pessoa física",
  contactEmail: "privacidade@mtrm.tech",
  aiProvider: "Google (Gemini), no plano pago",
} as const;
