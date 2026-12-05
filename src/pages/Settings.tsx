import { Download, Share, Check, SunMoon } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTheme } from "next-themes";
import { useProfile } from "@/hooks/useProfile";
import { usePWAInstall } from "@/providers/PWAInstallProvider";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";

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

  const handleThemeChange = (value: ThemeValue) => saveTheme.mutate(value);
  const { canInstall, isIOS, isStandalone, requestInstall, diagnostics } = usePWAInstall();
  const handleInstallPrompt = async () => {
    const outcome = await requestInstall();
    
    if (outcome === 'unavailable') {
      if (isIOS) {
        toast.info('No iOS, use o botão de Compartilhar para adicionar à tela de início');
      } else {
        toast.info('Instalação ainda não disponível. Aguarde alguns segundos e tente novamente.');
      }
    }
  };

  return (
    <div className="container max-w-4xl py-6 space-y-6">
      <div>
        <h1 className="text-3xl font-medium">Configurações</h1>
        <p className="text-muted-foreground mt-2">
          Gerencie suas preferências e configurações do app
        </p>
      </div>

      <Card variant="glass">
        <CardHeader>
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-lg bg-primary/10">
              <SunMoon className="h-5 w-5 text-primary" />
            </div>
            <div>
              <CardTitle>Aparência</CardTitle>
              <CardDescription>Por padrão o app segue o tema do seu aparelho</CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <div role="radiogroup" aria-label="Tema" className="grid grid-cols-3 gap-2">
            {THEME_OPTIONS.map((option) => (
              <Button
                key={option.value}
                role="radio"
                aria-checked={currentTheme === option.value}
                variant={currentTheme === option.value ? "default" : "outline"}
                onClick={() => handleThemeChange(option.value)}
                disabled={saveTheme.isPending}
              >
                {option.label}
              </Button>
            ))}
          </div>
        </CardContent>
      </Card>

      <Card variant="glass">
        <CardHeader>
          <div className="flex items-center gap-3">
            <Download className="h-5 w-5 text-primary" />
            <div>
              <CardTitle>Instalação do App</CardTitle>
              <CardDescription>
                Instale o app para acesso rápido e uso offline
              </CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {isStandalone ? (
            <div className="text-sm text-muted-foreground">
              ✓ App já está instalado
            </div>
          ) : (
            <div className="space-y-3">
              <p className="text-sm text-muted-foreground">
                Instale o app para:
              </p>
              <ul className="text-sm space-y-1 ml-4 list-disc text-muted-foreground">
                <li>Acesso mais rápido</li>
                <li>Funcionar offline</li>
                <li>Receber notificações</li>
                <li>Economizar dados móveis</li>
              </ul>

              {/* PWA Install */}
              <Card className="border-border/50">
                <CardHeader className="pb-3">
                  <CardTitle className="text-base flex items-center gap-2">
                    <Download className="h-4 w-4 text-primary" />
                    Instalação do App
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  {isStandalone ? (
                    <div className="flex items-center gap-2 text-sm text-muted-foreground">
                      <span className="flex items-center gap-2">
                        <span className="h-2 w-2 rounded-full bg-success" />
                        App já está instalado
                      </span>
                    </div>
                  ) : isIOS ? (
                    <div className="space-y-2">
                      <p className="text-sm text-muted-foreground">
                        Para instalar no iOS:
                      </p>
                      <ol className="text-xs text-muted-foreground space-y-1 list-decimal list-inside">
                        <li>Toque no botão de compartilhar (ícone de quadrado com seta)</li>
                        <li>Role para baixo e toque em "Adicionar à Tela de Início"</li>
                        <li>Toque em "Adicionar" para confirmar</li>
                      </ol>
                      <p className="text-xs text-muted-foreground pt-2">
                        💡 Após instalar, abra o app pela tela inicial para a melhor experiência.
                      </p>
                    </div>
                  ) : canInstall ? (
                    <div className="space-y-2">
                      <Button
                        onClick={handleInstallPrompt}
                        className="w-full"
                        variant="default"
                      >
                        <Download className="h-4 w-4 mr-2" />
                        Instalar Agora
                      </Button>
                      <p className="text-xs text-muted-foreground text-center">
                        Instale o app para acesso rápido e uso offline
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <div className="p-3 bg-muted/50 rounded-lg">
                        <p className="text-sm text-muted-foreground mb-2">
                          Instalação ainda não disponível. Verifique:
                        </p>
                        <ul className="text-xs text-muted-foreground space-y-1">
                          <li>✓ Use Chrome, Edge ou Samsung Internet</li>
                          <li>✓ Visite o app pelo menos 2 vezes</li>
                          <li>✓ Aguarde alguns segundos na página</li>
                          <li>✓ Conexão HTTPS ativa</li>
                        </ul>
                      </div>
                      <p className="text-xs text-muted-foreground text-center pt-1">
                        💡 Dica: Tente recarregar a página ou adicionar aos favoritos do navegador
                      </p>
                    </div>
                  )}
                  
                  {import.meta.env.DEV && diagnostics && (
                    <div className="text-xs text-muted-foreground space-y-1 pt-2 border-t mt-3">
                      <p className="font-semibold">🔧 Debug Info (Dev Only):</p>
                      <div className="grid grid-cols-2 gap-1">
                        <p>• SW Ready:</p>
                        <p className={diagnostics.swReady ? 'text-success' : 'text-destructive'}>
                          {diagnostics.swReady ? '✓ Sim' : '✗ Não'}
                        </p>
                        <p>• Manifest:</p>
                        <p className={diagnostics.manifestDetected ? 'text-success' : 'text-destructive'}>
                          {diagnostics.manifestDetected ? '✓ Sim' : '✗ Não'}
                        </p>
                        <p>• Can Install:</p>
                        <p className={canInstall ? 'text-success' : 'text-destructive'}>
                          {canInstall ? '✓ Sim' : '✗ Não'}
                        </p>
                        <p>• Standalone:</p>
                        <p className={isStandalone ? 'text-success' : 'text-muted-foreground'}>
                          {isStandalone ? '✓ Sim' : '- Não'}
                        </p>
                        <p>• iOS:</p>
                        <p className={isIOS ? 'text-info' : 'text-muted-foreground'}>
                          {isIOS ? '✓ Sim' : '- Não'}
                        </p>
                      </div>
                      <Button
                        onClick={() => {
                          console.log('=== PWA DIAGNOSTIC REPORT ===');
                          console.log('User Agent:', navigator.userAgent);
                          console.log('Standalone:', isStandalone);
                          console.log('iOS:', isIOS);
                          console.log('Can Install:', canInstall);
                          console.log('Diagnostics:', diagnostics);
                          console.log('SW Registration:', navigator.serviceWorker?.controller);
                          console.log('Manifest:', document.querySelector('link[rel="manifest"]'));
                          console.log('==============================');
                          toast.success('Diagnóstico completo no console');
                        }}
                        variant="outline"
                        size="sm"
                        className="w-full mt-2"
                      >
                        📋 Log Diagnóstico Completo
                      </Button>
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
