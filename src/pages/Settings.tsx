import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTheme } from "next-themes";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { LargeTitle, ListRow, ListSection, SegmentedControl } from "@/components/ios";
import { useProfile } from "@/hooks/useProfile";
import { usePWAInstall } from "@/providers/PWAInstallProvider";
import { supabase } from "@/integrations/supabase/client";
import { buildDataExport, downloadText } from "@/lib/dataExport";
import { todayISO } from "@/lib/formatters";

/*
 * Ajustes, no padrão iOS (PR 3 da redução de escopo): listas agrupadas,
 * uma decisão por linha. Perfil, contas e exclusão de conta são telas próprias.
 */

type ThemeValue = "system" | "light" | "dark";

const THEME_OPTIONS: { value: ThemeValue; label: string }[] = [
  { value: "system", label: "Sistema" },
  { value: "light", label: "Claro" },
  { value: "dark", label: "Escuro" },
];

export default function Settings() {
  const { data: profile } = useProfile();
  const queryClient = useQueryClient();
  const { setTheme } = useTheme();
  const currentTheme: ThemeValue = (profile?.theme_preference as ThemeValue) || "system";

  const saveTheme = useMutation({
    mutationFn: async (value: ThemeValue) => {
      if (!profile) throw new Error("Perfil não carregado");
      const { error } = await supabase
        .from("profiles")
        .update({ theme_preference: value === "system" ? null : value })
        .eq("id", profile.id);
      if (error) throw error;
    },
    onSuccess: (_data, value) => {
      setTheme(value);
      queryClient.invalidateQueries({ queryKey: ["profile"] });
    },
    onError: () => toast.error("Não foi possível salvar o tema"),
  });

  const { canInstall, isIOS, isStandalone, requestInstall, diagnostics } = usePWAInstall();

  const handleInstallPrompt = async () => {
    const outcome = await requestInstall();
    if (outcome === "unavailable") {
      toast.info(
        isIOS
          ? "No iPhone, use o botão Compartilhar e depois Adicionar à Tela de Início"
          : "A instalação ainda não está disponível. Espere alguns segundos e tente de novo.",
      );
    }
  };

  const cycleDay = profile?.billing_cycle_day ?? 1;

  const exportData = useMutation({
    mutationFn: buildDataExport,
    onSuccess: (csv) => {
      downloadText(`entenda-seus-gastos-${todayISO()}.csv`, csv);
      toast.success("Arquivo com seus dados baixado");
    },
    onError: () => toast.error("Não foi possível gerar o arquivo. Tente de novo."),
  });

  return (
    <div className="mx-auto min-h-screen max-w-2xl pb-8">
      <LargeTitle title="Ajustes" />

      <ListSection header="Sua conta">
        <ListRow title="Perfil e ciclo" subtitle={`O ciclo começa no dia ${cycleDay}`} to="/account/profile" />
        <ListRow title="Contas e cartões" to="/accounts" />
      </ListSection>

      <ListSection header="Aparência" footer="Em Sistema, o app segue o tema do seu aparelho.">
        <div className="px-4 py-2">
          <SegmentedControl
            label="Tema"
            value={currentTheme}
            onChange={(value) => saveTheme.mutate(value)}
            options={THEME_OPTIONS}
          />
        </div>
      </ListSection>

      <ListSection header="App na tela de início">
        {isStandalone ? (
          <ListRow title="App já está instalado" />
        ) : isIOS ? (
          <div className="px-4 py-3 text-[15px] leading-5">
            <p>Para instalar no iOS:</p>
            <ol className="mt-1 list-inside list-decimal text-muted-foreground">
              <li>Toque no botão Compartilhar</li>
              <li>Toque em "Adicionar à Tela de Início"</li>
              <li>Toque em "Adicionar"</li>
            </ol>
          </div>
        ) : canInstall ? (
          <ListRow title="Instalar o app" tone="primary" onClick={handleInstallPrompt} />
        ) : (
          <div className="px-4 py-3 text-[15px] leading-5 text-muted-foreground">
            Instalação ainda não disponível neste navegador. Use Chrome, Edge ou Samsung Internet e volte em
            alguns segundos.
          </div>
        )}
        {import.meta.env.DEV && diagnostics && (
          <div className="space-y-1 px-4 py-3 text-xs text-muted-foreground">
            <p className="font-semibold">Debug Info (só em desenvolvimento)</p>
            <p>SW pronto: {diagnostics.swReady ? "sim" : "não"}</p>
            <p>Manifest: {diagnostics.manifestDetected ? "sim" : "não"}</p>
            <p>Pode instalar: {canInstall ? "sim" : "não"}</p>
            <Button
              variant="outline"
              size="sm"
              onClick={() => console.log("PWA", { isStandalone, isIOS, canInstall, diagnostics })}
            >
              Registrar diagnóstico no console
            </Button>
          </div>
        )}
      </ListSection>

      <ListSection
        header="Privacidade"
        footer="O arquivo traz todos os seus gastos e entradas, para abrir em qualquer planilha."
      >
        <ListRow
          title={exportData.isPending ? "Gerando o arquivo..." : "Exportar meus dados (CSV)"}
          tone="primary"
          onClick={() => !exportData.isPending && exportData.mutate()}
        />
        <ListRow title="Termos de uso" to="/terms" />
        <ListRow title="Política de privacidade" to="/privacy" />
        <ListRow title="Excluir minha conta" to="/account/delete" tone="destructive" />
      </ListSection>
    </div>
  );
}
