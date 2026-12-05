import { ReactNode } from "react";
import { SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { AppSidebar } from "@/components/AppSidebar";
import BottomNav from "@/components/BottomNav";
import { useAutoTheme } from "@/hooks/useAutoTheme";

interface AppLayoutProps {
  children: ReactNode;
}

export default function AppLayout({ children }: AppLayoutProps) {
  // Tema salvo no perfil: só faz sentido logado, e assim o JS inicial das
  // páginas públicas não carrega o cliente Supabase.
  useAutoTheme();
  return (
    <SidebarProvider defaultOpen={true}>
      {/* Skip to main content link for keyboard navigation (a11y) */}
      <a href="#main-content" className="skip-to-main">
        Pular para o conteúdo principal
      </a>
      
      <div className="flex min-h-screen w-full">
        {/* Desktop Sidebar - Semantic HTML */}
        <aside className="hidden md:block" aria-label="Menu lateral de navegação">
          <AppSidebar />
        </aside>

        {/* Main Content - Semantic HTML with ID for skip link */}
        <main id="main-content" className="app-main flex-1 pb-16 md:pb-0 overflow-x-hidden" role="main">
          {/* Mobile trigger */}
          <header className="app-topbar glass-strong md:hidden sticky top-0 z-30 flex min-h-[3.25rem] items-center gap-3 border-b px-3">
            <SidebarTrigger className="h-11 w-11" aria-label="Abrir menu de navegação" />
            {/* Não é <h1>: cada página já tem o seu, e dois h1 por tela
                confundem a navegação por títulos do leitor de tela. */}
            <span className="text-[17px] font-semibold">Entenda seus Gastos</span>
          </header>

          {/* Page content */}
          <div className="min-h-[calc(100vh-3.5rem)] md:min-h-screen">
            {children}
          </div>
        </main>

        {/* Mobile Bottom Navigation */}
        <BottomNav />
      </div>
    </SidebarProvider>
  );
}
