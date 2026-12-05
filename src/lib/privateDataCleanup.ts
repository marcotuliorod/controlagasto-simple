/**
 * Limpeza de dado financeiro deixado no aparelho quando a sessão termina.
 *
 * Dois vazamentos fechados aqui:
 *
 * 1. Cache do React Query. As chaves (ex.: ["expenses", filtros]) não levam o
 *    id do usuário e o staleTime é de 5 min. Sem limpar, quem entrasse com
 *    outra conta na mesma aba via os gastos da conta anterior até o refetch.
 * 2. Cache Storage do service worker. Versões anteriores do `sw.js` guardavam
 *    respostas de `/rest/` e `/storage/` do Supabase. Elas ficavam no aparelho
 *    depois do logout (LGPD: dado financeiro em repouso sem necessidade).
 *
 * Os nomes abaixo são os caches privados que o SW já criou. O SW atual não
 * cria mais nenhum deles, e também os apaga no `activate`.
 */
import type { QueryClient } from "@tanstack/react-query";

export const PRIVATE_CACHE_NAMES = ["supabase-api-cache", "supabase-storage-cache"] as const;

export async function purgePrivateCaches(): Promise<void> {
  if (typeof caches === "undefined") return;
  await Promise.all(
    PRIVATE_CACHE_NAMES.map((name) => caches.delete(name).catch(() => false)),
  );
}

interface AuthLike {
  onAuthStateChange: (
    callback: (event: string, session: unknown) => void,
  ) => { data: { subscription: { unsubscribe: () => void } } };
}

/**
 * Liga a limpeza ao fim da sessão. Vale para qualquer caminho de saída
 * (botão de sair, exclusão de conta, token revogado em outro aparelho),
 * porque escuta o evento do Supabase em vez de cada botão.
 */
export function clearPrivateDataOnSignOut(auth: AuthLike, queryClient: QueryClient) {
  return auth.onAuthStateChange((event) => {
    if (event !== "SIGNED_OUT") return;
    queryClient.clear();
    void purgePrivateCaches();
  });
}
