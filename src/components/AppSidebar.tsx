import { NavLink, useLocation, useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import {
  Home,
  Receipt,
  TrendingUp,
  User,
  Settings,
  LogOut,
  Wallet,
  Heart,
  MessageCircle,
  FileUp,
  LucideIcon,
} from "lucide-react";
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuItem,
  SidebarMenuButton,
  SidebarFooter,
  SidebarHeader,
  useSidebar,
} from "@/components/ui/sidebar";
import { Button } from "@/components/ui/button";

interface MenuItem {
  title: string;
  url: string;
  icon: LucideIcon;
}

const mainItems: MenuItem[] = [
  { title: "Dashboard", url: "/dashboard", icon: Home },
  { title: "Importar Extrato", url: "/import-transactions", icon: FileUp },
  { title: "Despesas", url: "/expenses", icon: Receipt },
  { title: "Educadora", url: "/chat", icon: MessageCircle },
  { title: "Contas", url: "/accounts", icon: Wallet },
  { title: "Relatórios", url: "/reports", icon: TrendingUp },
  { title: "Saúde Financeira", url: "/financial-health", icon: Heart },
];

const accountItems: MenuItem[] = [
  { title: "Perfil & Metas", url: "/account/profile", icon: User },
  { title: "Configurações", url: "/settings", icon: Settings },
];

function MenuLink({ item, isCollapsed }: { item: MenuItem; isCollapsed: boolean }) {
  const location = useLocation();
  const isActive = location.pathname === item.url;
  return (
    <SidebarMenuItem>
      <SidebarMenuButton asChild>
        <NavLink
          to={item.url}
          className={isActive ? "bg-muted text-foreground font-medium" : "hover:bg-muted/50"}
          aria-current={isActive ? "page" : undefined}
        >
          <item.icon className="h-4 w-4" />
          {!isCollapsed && <span>{item.title}</span>}
        </NavLink>
      </SidebarMenuButton>
    </SidebarMenuItem>
  );
}

export function AppSidebar() {
  const { state } = useSidebar();
  const navigate = useNavigate();
  const isCollapsed = state === "collapsed";

  const handleSignOut = async () => {
    /*
     * `scope: 'local'` encerra SÓ esta sessão. O padrão do Supabase é `global`,
     * que revoga todos os refresh tokens do usuário — sair no navegador do
     * trabalho deslogava o celular junto, sem aviso nenhum.
     */
    await supabase.auth.signOut({ scope: "local" });
    navigate("/auth");
  };

  return (
    <Sidebar collapsible="icon" className="border-r">
      <SidebarHeader className="border-b p-4">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-md bg-muted">
            <Wallet className="h-5 w-5 text-foreground" />
          </div>
          {!isCollapsed && <span className="text-sm font-medium">Entenda seus Gastos</span>}
        </div>
      </SidebarHeader>

      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupLabel>Menu</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {mainItems.map((item) => (
                <MenuLink key={item.url} item={item} isCollapsed={isCollapsed} />
              ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>

        <SidebarGroup>
          <SidebarGroupLabel>Conta</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {accountItems.map((item) => (
                <MenuLink key={item.url} item={item} isCollapsed={isCollapsed} />
              ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>

      <SidebarFooter className="border-t p-4">
        <Button
          variant="ghost"
          size={isCollapsed ? "icon" : "default"}
          onClick={handleSignOut}
          className="w-full justify-start"
          aria-label="Sair"
        >
          <LogOut className="h-4 w-4" />
          {!isCollapsed && <span className="ml-2">Sair</span>}
        </Button>
      </SidebarFooter>
    </Sidebar>
  );
}
