/**
 * Extracts a user-displayable message from a caught value of unknown shape.
 * Use in `catch (error: unknown)` blocks instead of `catch (error: any)`.
 */
export function getErrorMessage(error: unknown, fallback = "Ocorreu um erro inesperado"): string {
  if (error instanceof Error) return error.message;
  if (typeof error === "string") return error;
  return fallback;
}

/**
 * Mensagens do Supabase Auth chegam em inglês ("Invalid login credentials") e
 * iam direto para o toast. Traduz as que o usuário de fato encontra no login e
 * no cadastro; o resto cai num texto genérico em português em vez de inglês.
 */
const AUTH_ERROR_PT: Array<[RegExp, string]> = [
  [/invalid login credentials/i, "E-mail ou senha incorretos."],
  [/email not confirmed/i, "Confirme seu e-mail antes de entrar. Verifique sua caixa de entrada."],
  [/user already registered|already been registered/i, "Já existe uma conta com este e-mail. Use a aba Entrar."],
  [/password should be at least/i, "A senha precisa ter pelo menos 6 caracteres."],
  [/unable to validate email|invalid email|email address .* is invalid/i, "Informe um e-mail válido."],
  [/rate limit|too many requests|security purposes/i, "Muitas tentativas seguidas. Aguarde um pouco e tente de novo."],
  [/failed to fetch|network/i, "Sem conexão com o servidor. Verifique sua internet e tente de novo."],
];

export function getAuthErrorMessage(error: unknown, fallback: string): string {
  const raw = getErrorMessage(error, fallback);
  for (const [pattern, pt] of AUTH_ERROR_PT) {
    if (pattern.test(raw)) return pt;
  }
  // Texto já em português (mensagem nossa) passa; inglês desconhecido não.
  return /[a-z]/i.test(raw) && /\b(the|is|not|invalid|error|failed)\b/i.test(raw) ? fallback : raw;
}
