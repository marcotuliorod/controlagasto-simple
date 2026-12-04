import { Card } from "@/components/ui/card";
import { Markdown } from "@/components/Markdown";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Lightbulb, AlertCircle, CheckCircle2, TrendingUp, RefreshCw, Info } from "lucide-react";
import { useInsights, Insight } from "@/hooks/useInsights";
import { Skeleton } from "@/components/ui/skeleton";

const getInsightIcon = (type: Insight["type"]) => {
  switch (type) {
    case "positive":
      return <CheckCircle2 className="w-5 h-5 text-success" />;
    case "warning":
      return <AlertCircle className="w-5 h-5 text-warning" />;
    case "tip":
      return <Lightbulb className="w-5 h-5 text-info" />;
    default:
      // "info" (cálculo local) e qualquer tipo novo: ícone neutro, em vez de nada.
      return <Info className="w-5 h-5 text-muted-foreground" />;
  }
};

const getInsightVariant = (type: Insight["type"]) => {
  switch (type) {
    case "positive":
      return "default";
    case "warning":
      return "destructive";
    case "tip":
      return "secondary";
  }
};

export function InsightsCard() {
  const { data, isLoading, error, refetch, dataUpdatedAt } = useInsights();

  const lastUpdate = dataUpdatedAt ? new Date(dataUpdatedAt).toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit'
  }) : null;

  if (isLoading) {
    return (
      <Card className="p-6 shadow-card">
        <div className="flex items-center gap-2 mb-4">
          <TrendingUp className="w-5 h-5 text-accent" />
          <h2 className="text-xl font-semibold">Insights Personalizados</h2>
        </div>
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="flex items-start gap-3">
              <Skeleton className="w-5 h-5 rounded-full flex-shrink-0" />
              <div className="flex-1 space-y-2">
                <Skeleton className="h-4 w-full" />
                <Skeleton className="h-4 w-3/4" />
              </div>
            </div>
          ))}
        </div>
      </Card>
    );
  }

  if (error) {
    return (
      <Card className="p-6 shadow-card border-destructive/50">
        <div className="flex items-center gap-2 mb-2">
          <AlertCircle className="w-5 h-5 text-destructive" />
          <h2 className="text-xl font-semibold">Insights Indisponíveis</h2>
        </div>
        <p className="text-sm text-muted-foreground">
          Não foi possível gerar insights no momento. Tente novamente mais tarde.
        </p>
      </Card>
    );
  }

  const isLocal = data?.fallback === true;

  if (!data?.insights || data.insights.length === 0) {
    return (
      <Card className="p-6 shadow-card">
        <div className="flex items-center gap-2 mb-2">
          <TrendingUp className="w-5 h-5 text-accent" />
          <h2 className="text-xl font-semibold">Insights Personalizados</h2>
        </div>
        <p className="text-sm text-muted-foreground">
          Adicione mais despesas para receber insights personalizados sobre seus gastos.
        </p>
      </Card>
    );
  }

  return (
    <Card className="glass-soft p-6 shadow-card">
      <div className="flex items-center gap-2 mb-4">
        <TrendingUp className="w-5 h-5 text-accent" />
        <h2 className="text-xl font-semibold">Insights Personalizados</h2>
        <Badge variant="outline" className="ml-auto">
          {isLocal ? "Automático" : "IA"}
        </Badge>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => refetch()}
          aria-label="Atualizar insights"
          disabled={isLoading}
          className="ml-2"
        >
          <RefreshCw className={`h-4 w-4 ${isLoading ? 'animate-spin' : ''}`} />
        </Button>
      </div>
      {lastUpdate && (
        <p className="text-xs text-muted-foreground mb-3">
          Atualizado em {lastUpdate}
        </p>
      )}
      {isLocal && (
        <p role="status" className="text-xs text-muted-foreground mb-3">
          A IA não respondeu agora. Estes números foram calculados direto dos seus
          gastos. Atualize daqui a alguns minutos para ver a análise completa.
        </p>
      )}
      <div className="space-y-4">
        {data.insights.map((insight, index) => (
          <div
            key={index}
            className="flex items-start gap-3 p-3 rounded-lg bg-muted/30 hover:bg-muted/50 transition-colors"
          >
            <div className="flex-shrink-0 mt-0.5">
              {getInsightIcon(insight.type)}
            </div>
            <div className="flex-1">
              <Markdown inline content={insight.message} className="text-sm leading-relaxed" />
            </div>
          </div>
        ))}
      </div>
    </Card>
  );
}
