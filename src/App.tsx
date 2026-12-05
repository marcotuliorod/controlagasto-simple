import React, { Suspense, lazy, useEffect } from "react";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { ThemeProvider } from "next-themes";
import { Loader2 } from "lucide-react";
import RequireOnboarding from "./routes/RequireOnboarding";
import { REMOVED_ROUTES } from "./routes/removedRoutes";
import InstallPWA from "./components/InstallPWA";
import { PWAInstallProvider } from "./providers/PWAInstallProvider";
import { ScreenReaderAnnouncer } from "./components/ScreenReaderAnnouncer";
import { useAutoTheme } from "./hooks/useAutoTheme";
import { supabase } from "@/integrations/supabase/client";
import { clearPrivateDataOnSignOut } from "@/lib/privateDataCleanup";

// Lazy load pages for code splitting
const Index = lazy(() => import("./pages/Index"));
const Auth = lazy(() => import("./pages/Auth"));
const Onboarding = lazy(() => import("./pages/Onboarding"));
const Dashboard = lazy(() => import("./pages/Dashboard"));
const Reports = lazy(() => import("./pages/Reports"));
const ExpensesVirtualized = lazy(() => import("./pages/ExpensesVirtualized"));
const EditExpense = lazy(() => import("./pages/EditExpense"));
const Privacy = lazy(() => import("./pages/Privacy"));
const Terms = lazy(() => import("./pages/Terms"));
const DeleteAccount = lazy(() => import("./pages/DeleteAccount"));
const AccountProfile = lazy(() => import("./pages/AccountProfile"));
const FinancialHealth = lazy(() => import("./pages/FinancialHealth"));
const ChatAssistant = lazy(() => import("./pages/ChatAssistant"));
const Settings = lazy(() => import("./pages/Settings"));
const Accounts = lazy(() => import("./pages/Accounts"));
const AccountDashboard = lazy(() => import("./pages/AccountDashboard"));
const ImportTransactions = lazy(() => import("./pages/ImportTransactions"));
const NotFound = lazy(() => import("./pages/NotFound"));

// Layout wrapper
const AppLayout = lazy(() => import("./components/AppLayout"));

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 1000 * 60 * 5, // 5 minutes
      refetchOnWindowFocus: false,
    },
  },
});

const LoadingFallback = () => (
  <div className="min-h-screen flex items-center justify-center">
    <Loader2 className="h-12 w-12 animate-spin text-primary" />
  </div>
);

// Aplica o tema salvo no perfil (sem escolha: o do sistema).
// Componente próprio para poder usar hooks que dependem do ThemeProvider e
// do QueryClientProvider, montados acima de App no retorno do JSX.
const AutoThemeSync = () => {
  useAutoTheme();
  return null;
};

const App = () => {
  // Ao sair, nada da conta anterior pode ficar na memória nem no aparelho.
  useEffect(() => {
    const { data } = clearPrivateDataOnSignOut(supabase.auth, queryClient);
    return () => data.subscription.unsubscribe();
  }, []);

  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider attribute="class" defaultTheme="system" enableSystem>
        <TooltipProvider>
          <PWAInstallProvider>
            <BrowserRouter>
              <Sonner />
              <InstallPWA />
              <ScreenReaderAnnouncer />
              <AutoThemeSync />
              <Suspense fallback={<LoadingFallback />}>
              <Routes>
              {/* Public routes */}
              <Route path="/" element={<Index />} />
              <Route path="/auth" element={<Auth />} />
              <Route path="/privacy" element={<Privacy />} />
              <Route path="/terms" element={<Terms />} />
              
              {/* Onboarding route */}
              <Route element={<RequireOnboarding />}>
                <Route path="/onboarding" element={<Onboarding />} />
              </Route>
              
              {/* Authenticated routes with layout */}
              <Route path="/dashboard" element={<AppLayout><Dashboard /></AppLayout>} />
              {/* Lançamento manual saiu: gastos entram só por extrato/fatura.
                  A rota continua existindo para não quebrar link antigo nem
                  shell de PWA já instalado, redirecionando para a importação. */}
              <Route path="/add-expense" element={<Navigate to="/import-transactions" replace />} />
              <Route path="/expenses" element={<AppLayout><ExpensesVirtualized /></AppLayout>} />
              <Route path="/expenses/:id/edit" element={<AppLayout><EditExpense /></AppLayout>} />
              <Route path="/reports" element={<AppLayout><Reports /></AppLayout>} />
              <Route path="/financial-health" element={<AppLayout><FinancialHealth /></AppLayout>} />
              <Route path="/chat" element={<AppLayout><ChatAssistant /></AppLayout>} />
              <Route path="/accounts" element={<AppLayout><Accounts /></AppLayout>} />
              <Route path="/accounts/:accountId" element={<AppLayout><AccountDashboard /></AppLayout>} />
              <Route path="/settings" element={<AppLayout><Settings /></AppLayout>} />
              <Route path="/import-transactions" element={<AppLayout><ImportTransactions /></AppLayout>} />
              <Route path="/account/profile" element={<AppLayout><AccountProfile /></AppLayout>} />
              <Route path="/account/delete" element={<AppLayout><DeleteAccount /></AppLayout>} />
              
              {/* Funcionalidades removidas na redução de escopo (12/2026): link
                  salvo e PWA já instalado caem no início em vez do 404. */}
              {REMOVED_ROUTES.map((path) => (
                <Route key={path} path={path} element={<Navigate to="/dashboard" replace />} />
              ))}

              {/* ADD ALL CUSTOM ROUTES ABOVE THE CATCH-ALL "*" ROUTE */}
              <Route path="*" element={<NotFound />} />
            </Routes>
          </Suspense>
        </BrowserRouter>
      </PWAInstallProvider>
    </TooltipProvider>
  </ThemeProvider>
</QueryClientProvider>
  );
};

export default App;
