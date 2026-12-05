import type { User } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { getSessionUser } from "@/lib/sessionUser";

/**
 * Usuário logado, lido da sessão local — sem ida ao servidor.
 *
 * `getSessionUser()` faz um GET em /auth/v1/user a cada chamada. Ele
 * estava no começo de quase todo queryFn só para pegar o `user.id` do filtro,
 * então cada consulta virava duas viagens em série (auth, depois dados), e o
 * Dashboard sozinho disparava meia dúzia dessas validações em paralelo.
 *
 * Aqui o id serve só para filtrar; quem garante o isolamento é o RLS no banco,
 * que valida o JWT de verdade em toda requisição. `getSession()` lê o
 * localStorage e só vai à rede quando precisa renovar um token vencido.
 *
 * Mantém o formato `{ data: { user } }` de `getUser()` para a troca ser
 * mecânica nos chamadores.
 */
export async function getSessionUser(): Promise<{ data: { user: User | null } }> {
  const {
    data: { session },
  } = await supabase.auth.getSession();
  return { data: { user: session?.user ?? null } };
}
