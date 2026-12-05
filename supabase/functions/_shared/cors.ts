/**
 * Cabeçalhos CORS de todas as edge functions. Antes cada function declarava a
 * sua cópia idêntica; mudar a política (ex.: restringir a origem ao domínio do
 * app) exigia editar doze arquivos e torcer para não esquecer nenhum.
 */
export const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};
