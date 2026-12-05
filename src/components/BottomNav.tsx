import { NavLink } from "react-router-dom";
import { BarChart3, FileUp, List, MessageCircle } from "lucide-react";

/*
 * Barra de abas do celular, no padrão iOS: cápsula flutuante em material
 * translúcido, quatro destinos, a aba atual com fundo tonal. Os destinos são
 * os do produto enxuto (plano de redução de escopo, 12/2026).
 */
export const TAB_ITEMS = [
  { path: "/dashboard", icon: BarChart3, label: "Início" },
  { path: "/import-transactions", icon: FileUp, label: "Importar" },
  { path: "/expenses", icon: List, label: "Despesas" },
  { path: "/chat", icon: MessageCircle, label: "Educadora" },
] as const;

export default function BottomNav() {
  return (
    <nav
      className="app-bottom-nav glass-strong fixed bottom-0 left-0 right-0 z-40 md:hidden"
      aria-label="Navegação principal"
    >
      <div className="flex items-stretch gap-1 p-1.5">
        {TAB_ITEMS.map((item) => (
          <NavLink
            key={item.path}
            to={item.path}
            className={({ isActive }) =>
              `flex min-h-[3.25rem] flex-1 flex-col items-center justify-center gap-0.5 rounded-full text-[11px] font-semibold leading-[13px] transition-colors ${
                isActive ? "bg-accent text-primary" : "text-muted-foreground hover:text-foreground"
              }`
            }
            aria-label={item.label}
          >
            <item.icon className="h-6 w-6" aria-hidden="true" />
            <span>{item.label}</span>
          </NavLink>
        ))}
      </div>
    </nav>
  );
}
