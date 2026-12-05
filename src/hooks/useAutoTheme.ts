import { useEffect } from "react";
import { useTheme } from "next-themes";
import { useProfile } from "./useProfile";

/**
 * Tema do app: o escolhido no perfil (`theme_preference`) ou, sem escolha,
 * o do sistema operacional. O antigo "automático por horário" saiu: trocava
 * o visual entre o login e o app e ignorava a preferência do aparelho.
 */
export function useAutoTheme() {
  const { setTheme } = useTheme();
  const { data: profile } = useProfile();

  useEffect(() => {
    if (!profile) return;
    setTheme(profile.theme_preference || "system");
  }, [profile, setTheme]);
}
