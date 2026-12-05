import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export interface Insight {
  // "info" é o tipo que o cálculo local usa (services/ai, FinancialInsights).
  type: "positive" | "warning" | "tip" | "info";
  message: string;
}

export interface InsightsResponse {
  insights: Insight[];
  /**
   * true quando os insights vieram do cálculo local, e não da IA (o modelo
   * falhou ou não respondeu nada aproveitável). Ausente em respostas de uma
   * versão antiga da edge function: tratar como false.
   */
  fallback?: boolean;
  context?: Record<string, unknown>;
}

export const useInsights = () => {
  return useQuery({
    queryKey: ["insights"],
    queryFn: async () => {
      const { data, error } = await supabase.functions.invoke<InsightsResponse>(
        "generate-insights",
        { body: {} }
      );

      if (error) throw error;
      return data;
    },
    staleTime: 1000 * 60 * 15, // Cache for 15 minutes
    refetchOnWindowFocus: false, // Don't refetch on window focus (expensive AI call)
    // Sem retry: o serviço de IA já re-tenta e cai no modelo reserva. Repetir
    // aqui multiplicava as chamadas ao modelo justamente quando ele está
    // respondendo 429.
    retry: false,
  });
};
