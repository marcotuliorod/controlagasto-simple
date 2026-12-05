/**
 * Telas que saíram do app na redução de escopo (12/2026). As rotas
 * redirecionam para o início, para não quebrar link salvo nem PWA instalado.
 */
export const REMOVED_ROUTES = [
  "/education",
  "/quiz",
  "/simulator",
  "/audit-logs",
  "/scheduled-exports",
  "/notification-settings",
  "/recurring-expenses",
  // PR 3 (Raio-X): o resumo do ciclo substitui relatórios, score e painel por conta.
  "/reports",
  "/financial-health",
];
