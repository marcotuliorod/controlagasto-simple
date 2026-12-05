import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { AIServiceError, callAIService } from '../_shared/aiService.ts';
import { extractPdfText } from '../_shared/pdfText.ts';
import { autoDetectMapping, needsColumnMapping } from '../_shared/csvMapping.ts';
import {
  type CsvMapping,
  type RawRow,
  csvRowsToRaw,
  detectInstallment,
  merchantKey,
  parseCSV,
  parseOFX,
} from '../_shared/importParsers.ts';
import { isReliable, parseStatement } from '../_shared/statementParser.ts';
import {
  type BankInfo,
  type TransactionClassification,
  type UserCategory,
  classifyTransaction,
  detectBank,
  extractMerchant,
  suggestCategory,
} from '../_shared/transactionClassification.ts';

import { corsHeaders } from '../_shared/cors.ts';
import { withTiming } from '../_shared/timing.ts';

/** Registro já gravado, para achar duplicata: gasto ou entrada. */
interface ExistingRecord {
  date: string;
  amount: number;
  label: string | null;
  kind: 'expense' | 'movement';
}

/**
 * Traduz um erro interno na resposta que o usuário pode ver.
 *
 * O catch final serializava `String(error)` cru, então quem exportava um CSV
 * vazio recebia "Error: CSV file must have at least a header and one data row"
 * na tela. Erro de cliente também virava 500, o que confunde a observabilidade.
 */
function toPublicError(error: unknown): { status: number; message: string } {
  if (error instanceof AIServiceError) {
    return { status: error.status, message: error.publicMessage };
  }

  const raw = error instanceof Error ? error.message : String(error);

  if (raw.includes('Missing authorization header') || raw.includes('Invalid user token')) {
    return { status: 401, message: 'Sessão expirada. Entre novamente para importar.' };
  }
  if (raw.includes('at least a header and one data row')) {
    return {
      status: 400,
      message: 'O arquivo está vazio ou só tem o cabeçalho. Exporte o extrato novamente.',
    };
  }
  if (raw.includes('Missing required fields')) {
    return { status: 400, message: 'Requisição incompleta. Recarregue a página e tente de novo.' };
  }
  if (raw.startsWith('Formato não suportado')) {
    return { status: 400, message: raw };
  }

  return {
    status: 500,
    message: 'Não foi possível processar o arquivo. Tente novamente ou exporte o extrato em CSV.',
  };
}

// =============================================================================
// INTERFACES
// =============================================================================

interface ParsedTransaction {
  date: string;
  description: string;
  merchant: string;
  amount: number;
  type: 'debit' | 'credit';
  balance?: number;
  suggestedCategory?: {
    id: string | null;
    name: string;
    confidence: 'high' | 'medium' | 'low';
  };
  isDuplicate: boolean;
  duplicateReason?: string;
  originalRow?: number;
  classification?: TransactionClassification;
  originalDescription?: string;
  documentNumber?: string;
  installment?: { number: number; total: number };
}

interface ImportResult {
  transactions: ParsedTransaction[];
  totalCount: number;
  duplicatesCount: number;
  excludedCount: number;
  reviewCount: number;
  columns?: string[];
  previewRows?: string[][];
  needsMapping: boolean;
  detectedBank?: BankInfo | null;
}

// =============================================================================
// ENRIQUECIMENTO (igual para CSV, OFX e PDF)
// =============================================================================

interface EnrichContext {
  categories: UserCategory[];
  /** Estabelecimento normalizado → categoria: regra do usuário vence o histórico. */
  knownMerchants: Record<string, string>;
}

/**
 * Transforma a linha crua no formato do app: classifica, extrai o
 * estabelecimento, lê a parcela e sugere a categoria. Era repetido em três
 * lugares (CSV, OFX e PDF), cada um com um detalhe diferente.
 */
function enrich(
  raw: RawRow & { forcedClassification?: TransactionClassification; documentNumber?: string },
  rowNum: number,
  ctx: EnrichContext,
): ParsedTransaction {
  const classification = raw.forcedClassification ?? classifyTransaction(raw.description, raw.type);
  const merchant = raw.name || extractMerchant(raw.description);
  const installment = detectInstallment(raw.description) ?? undefined;

  return {
    date: raw.date,
    description: raw.description,
    merchant,
    amount: raw.amount,
    type: raw.type,
    suggestedCategory: suggestCategory(raw.description, merchant, ctx.categories, ctx.knownMerchants),
    isDuplicate: false,
    originalRow: rowNum,
    classification,
    originalDescription: raw.description,
    documentNumber: raw.documentNumber,
    installment,
  };
}

// =============================================================================
// PDF PARSING WITH AI
// =============================================================================

/**
 * Fluxo de PDF em camadas (Fase 4). A ordem importa: cada degrau só existe
 * porque o anterior não deu conta.
 *
 *  1. Extrai o texto localmente. Nada sai do servidor.
 *  2. Tenta ler as transações por regra determinística. Se der certo, NENHUMA
 *     chamada de IA acontece — sem custo, sem latência de rede e sem enviar
 *     titular, conta ou CPF para fora.
 *  3. Se a regra não reconhecer o layout, manda o TEXTO para a IA, e o serviço
 *     redige o que é dado pessoal antes de chamar o modelo.
 *  4. Só se não houver camada de texto (PDF escaneado) o arquivo inteiro vai
 *     para a IA com visão — que é o único caminho possível nesse caso.
 */
async function parsePDF(
  pdfBytes: Uint8Array,
  ctx: EnrichContext,
  userToken: string
): Promise<{ transactions: ParsedTransaction[]; error?: string; detectedBank?: BankInfo | null; usedAI: boolean }> {
  let extracted: Awaited<ReturnType<typeof extractPdfText>> | null = null;
  try {
    extracted = await extractPdfText(pdfBytes);
    console.log(`PDF: ${extracted.pages} página(s), ${extracted.text.length} chars, camada de texto: ${extracted.hasTextLayer}`);
  } catch (error) {
    // Falha na extração não é fatal: ainda dá para tentar a IA.
    console.warn("Falha ao extrair texto do PDF, caindo para IA:", error);
  }

  if (extracted?.hasTextLayer) {
    const parsed = parseStatement(extracted.text);
    const detectedBank = detectBank(extracted.text);

    if (isReliable(parsed)) {
      console.log(`Extrato lido localmente: ${parsed.transactions.length} transações, sem chamar IA`);
      const transactions = parsed.transactions.map((tx, index) =>
        enrich(
          {
            date: tx.date,
            description: tx.description,
            amount: Math.abs(tx.amount),
            // Sem indicador explícito, débito é o padrão — é o caso comum em
            // fatura de cartão, onde tudo é saída.
            type: tx.indicator === "C" ? "credit" : "debit",
          },
          index + 1,
          ctx,
        )
      );
      return { transactions, detectedBank, usedAI: false };
    }

    console.log(
      `Regra determinística não reconheceu o layout (${parsed.transactions.length} lidas, ` +
      `${parsed.unparsedCount} ilegíveis). Enviando texto redigido à IA.`
    );
    const viaText = await parseStatementViaAI({ text: extracted.text }, ctx, userToken);
    return { ...viaText, detectedBank: viaText.detectedBank ?? detectedBank, usedAI: true };
  }

  console.log("PDF sem camada de texto (provavelmente escaneado). Enviando arquivo à IA.");
  const viaDocument = await parseStatementViaAI(
    { mimeType: "application/pdf", data: bytesToBase64(pdfBytes) },
    ctx,
    userToken
  );
  return { ...viaDocument, usedAI: true };
}
async function parseStatementViaAI(
  payload: { text: string } | { mimeType: string; data: string },
  ctx: EnrichContext,
  userToken: string
): Promise<{ transactions: ParsedTransaction[]; error?: string; detectedBank?: BankInfo | null }> {
  try {
    // A extração roda no serviço de IA (services/ai). Some daqui: o PDF
    // disfarçado de image_url (hack do gateway antigo), o parsing defensivo em
    // três níveis e a validação de data/valor — o serviço já devolve
    // transações validadas e normalizadas, descartando as inaproveitáveis.
    //
    // O que fica: classificação, extração de comerciante e sugestão de
    // categoria, que são determinísticas e dependem dos dados do usuário.
    const aiResult = await callAIService<{
      transactions: Array<{
        date: string;
        description: string;
        amount: number;
        type: "debit" | "credit" | "investment";
        documentNumber: string | null;
      }>;
      discarded: number;
    }>("/v1/statement", payload, userToken);

    const parsed = aiResult;

    if (aiResult.discarded > 0) {
      console.warn(`Serviço de IA descartou ${aiResult.discarded} linha(s) inválida(s)`);
    }

    // detectBank rodava sobre o texto cru do modelo, que não existe mais.
    // As descrições concatenadas carregam os mesmos marcadores de banco.
    const detectedBank = detectBank(
      aiResult.transactions.map((t) => t.description).join("\n"),
    );
    console.log("Detected bank:", detectedBank?.displayName || "None");

    console.log(`AI extracted ${parsed.transactions.length} transactions`);

    // Convert to ParsedTransaction format with classification
    const transactions: ParsedTransaction[] = [];
    let rowNum = 0;

    for (const tx of parsed.transactions) {
      rowNum++;
      
      if (!tx.date || !tx.description || tx.amount === undefined) {
        console.warn(`Skipping invalid transaction at row ${rowNum}:`, tx);
        continue;
      }

      const dateMatch = String(tx.date).match(/(\d{4})-(\d{2})-(\d{2})/);
      if (!dateMatch) {
        console.warn(`Invalid date format at row ${rowNum}:`, tx.date);
        continue;
      }

      const amount = typeof tx.amount === 'number' ? tx.amount : parseFloat(String(tx.amount).replace(',', '.'));
      if (isNaN(amount) || amount <= 0) {
        console.warn(`Invalid amount at row ${rowNum}:`, tx.amount);
        continue;
      }

      transactions.push(enrich(
        {
          date: tx.date,
          description: tx.description,
          amount: Math.abs(amount),
          type: tx.type === 'credit' || tx.type === 'investment' ? 'credit' : 'debit',
          // A IA marca aplicação e resgate como "investment" sem dizer o
          // sentido (o valor vem sempre positivo); a descrição decide:
          // resgate é volta de dinheiro, não aporte.
          forcedClassification: tx.type === 'investment'
            ? (/resgat/i.test(tx.description) ? 'redemption' : 'investment')
            : undefined,
          // O serviço usa null para "ausente"; ParsedTransaction usa undefined.
          documentNumber: tx.documentNumber ?? undefined,
        },
        rowNum,
        ctx,
      ));
    }

    console.log(`Returning ${transactions.length} valid transactions`);
    return { transactions, detectedBank };

  } catch (error) {
    console.error("Error in parseStatementViaAI:", error);

    if (error instanceof AIServiceError) {
      // Aqui existe uma saída concreta que o usuário pode tomar sozinho, então
      // vale apontá-la: a importação de CSV não passa por IA nenhuma.
      return {
        transactions: [],
        error: `${error.publicMessage} Exporte o extrato em CSV — esse formato é lido sem IA.`,
      };
    }

    if (error instanceof Error) {
      if (error.name === 'AbortError') {
        return { transactions: [], error: "Timeout ao processar PDF. O arquivo pode ser muito grande." };
      }
      return { transactions: [], error: `Erro ao processar PDF: ${error.message}` };
    }
    
    return { transactions: [], error: "Não foi possível processar o PDF. Tente exportar em formato CSV." };
  }
}
// =============================================================================
// DUPLICATE DETECTION
// =============================================================================

/** Classificações gravadas em `money_movements` (igual a `src/lib/importSelection.ts`). */
const MOVEMENT_CLASSIFICATIONS: readonly string[] = ['income', 'yield', 'investment', 'redemption', 'refund'];

/**
 * Gasto é comparado com gasto e entrada com entrada: mesmo valor, até um dia
 * de diferença e o começo do nome batendo.
 */
function checkDuplicates(
  transactions: ParsedTransaction[],
  existing: ExistingRecord[]
): ParsedTransaction[] {
  return transactions.map(tx => {
    const kind = MOVEMENT_CLASSIFICATIONS.includes(tx.classification ?? '') ? 'movement' : 'expense';
    const txDate = new Date(tx.date);
    const label = tx.merchant.toLowerCase();

    const duplicate = existing.find(rec => {
      if (rec.kind !== kind) return false;
      const dayDiff = Math.abs((txDate.getTime() - new Date(rec.date).getTime()) / (1000 * 60 * 60 * 24));
      const amountMatch = Math.abs(rec.amount - tx.amount) < 0.01;
      const recLabel = rec.label?.toLowerCase() || '';
      const labelMatch = recLabel.includes(label.substring(0, 10)) || label.includes(recLabel.substring(0, 10));
      return dayDiff <= 1 && amountMatch && labelMatch;
    });

    if (duplicate) {
      return {
        ...tx,
        isDuplicate: true,
        duplicateReason: `Similar: ${duplicate.date} - ${duplicate.label}`
      };
    }

    return tx;
  });
}

/** Contagens que a tela de revisão mostra nas abas. */
function summarize(transactions: ParsedTransaction[]) {
  return {
    totalCount: transactions.length,
    duplicatesCount: transactions.filter(t => t.isDuplicate).length,
    excludedCount: transactions.filter(t =>
      ['investment', 'redemption', 'yield', 'refund', 'government', 'income', 'ignore', 'card_payment'].includes(t.classification || '')
    ).length,
    reviewCount: transactions.filter(t => t.classification === 'transfer').length,
  };
}

async function generateFileHash(content: string): Promise<string> {
  const encoder = new TextEncoder();
  const data = encoder.encode(content);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
}


/**
 * Teto por tipo, conferido aqui e no cliente (`MAX_FILE_SIZE_MB` em
 * useImportTransactions.ts). PDF é menor porque o escaneado segue em base64
 * para a IA.
 */
const MAX_BYTES: Record<string, number> = {
  csv: 10 * 1024 * 1024,
  ofx: 10 * 1024 * 1024,
  pdf: 5 * 1024 * 1024,
};

interface Upload {
  bytes: Uint8Array | null;
  fileType: string | null;
  mapping?: CsvMapping;
}

/**
 * Lê o arquivo do corpo. O app manda multipart/form-data com o arquivo cru
 * (base64 dentro de JSON inflava o upload em um terço). JSON com base64
 * continua aceito para o app antigo que ainda esteja em cache no aparelho.
 */
async function readUpload(req: Request): Promise<Upload> {
  const contentType = req.headers.get('content-type') ?? '';
  if (contentType.includes('multipart/form-data')) {
    const form = await req.formData();
    const file = form.get('file');
    const rawMapping = form.get('mapping');
    return {
      bytes: file instanceof File ? new Uint8Array(await file.arrayBuffer()) : null,
      fileType: typeof form.get('fileType') === 'string' ? String(form.get('fileType')) : null,
      mapping: typeof rawMapping === 'string' && rawMapping ? JSON.parse(rawMapping) : undefined,
    };
  }

  const body = await req.json();
  const base64 = typeof body.fileContent === 'string'
    ? body.fileContent.replace(/^data:[^;]+;base64,/, '')
    : '';
  return {
    bytes: base64 ? Uint8Array.from(atob(base64), (c) => c.charCodeAt(0)) : null,
    fileType: body.fileType ?? null,
    mapping: body.mapping,
  };
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

// =============================================================================
// MAIN HANDLER
// =============================================================================

serve(withTiming('process-import-file', async (req, perf) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      throw new Error('Missing authorization header');
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const supabaseKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const supabase = createClient(supabaseUrl, supabaseKey, {
      auth: { autoRefreshToken: false, persistSession: false }
    });

    const token = authHeader.replace('Bearer ', '');
    const { data: { user }, error: userError } = await supabase.auth.getUser(token);
    
    if (userError || !user) {
      throw new Error('Invalid user token');
    }

    const upload = await readUpload(req);
    const { fileType, mapping: customMapping } = upload;
    if (!upload.bytes || !fileType) {
      throw new Error('Missing required fields: fileContent, fileType');
    }

    const limit = MAX_BYTES[fileType];
    if (limit && upload.bytes.byteLength > limit) {
      return new Response(
        JSON.stringify({
          success: false,
          error: `Arquivo muito grande. O limite é ${limit / (1024 * 1024)} MB.`,
        }),
        { status: 413, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
      );
    }

    console.log(`Processing ${fileType} file for user ${user.id}`);
    perf.tag('file_type', String(fileType));
    perf.count('bytes', upload.bytes.byteLength);

    // Os bytes chegam crus (multipart) ou do base64 legado; o texto é sempre
    // decodificado como UTF-8. atob() sozinho mapeava byte a byte como
    // Latin-1, e extrato com acento chegava como mojibake ("ção" -> "Ã§Ã£o").
    const content = new TextDecoder('utf-8').decode(upload.bytes);
    const fileHash = await generateFileHash(content);

    // Check for existing import
    const { data: existingImport } = await supabase
      .from('import_sessions')
      .select('id')
      .eq('user_id', user.id)
      .eq('file_hash', fileHash)
      .eq('status', 'completed')
      .single();

    if (existingImport) {
      return new Response(
        JSON.stringify({ 
          success: false, 
          error: 'Este arquivo já foi importado anteriormente.',
          alreadyImported: true 
        }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Fetch user's categories
    const { data: categories } = await supabase
      .from('categories')
      .select('id, name, icon, color')
      .or(`user_id.eq.${user.id},is_default.eq.true`);

    // Registros dos últimos 3 meses, para achar duplicata.
    const threeMonthsAgo = new Date();
    threeMonthsAgo.setMonth(threeMonthsAgo.getMonth() - 3);
    const since = threeMonthsAgo.toISOString().slice(0, 10);

    const [{ data: existingExpenses }, { data: existingMovements }, { data: historicalData }, { data: rules }] =
      await Promise.all([
        supabase.from('expenses').select('date, amount, merchant').eq('user_id', user.id).gte('date', since),
        supabase.from('money_movements').select('date, amount, description').eq('user_id', user.id).gte('date', since),
        supabase
          .from('expenses')
          .select('merchant, category_id')
          .eq('user_id', user.id)
          .not('category_id', 'is', null)
          .not('merchant', 'is', null)
          .order('created_at', { ascending: false })
          .limit(500),
        supabase.from('merchant_rules').select('merchant_key, category_id').eq('user_id', user.id),
      ]);

    const existing: ExistingRecord[] = [
      ...(existingExpenses ?? []).map(e => ({ date: e.date, amount: Number(e.amount), label: e.merchant, kind: 'expense' as const })),
      ...(existingMovements ?? []).map(m => ({ date: m.date, amount: Number(m.amount), label: m.description, kind: 'movement' as const })),
    ];

    // Histórico primeiro; a regra que a pessoa escolheu sobrescreve.
    const knownMerchants: Record<string, string> = {};
    historicalData?.forEach(exp => {
      const key = merchantKey(exp.merchant ?? '');
      if (key && exp.category_id && !knownMerchants[key]) knownMerchants[key] = exp.category_id;
    });
    rules?.forEach(rule => { knownMerchants[rule.merchant_key] = rule.category_id; });

    const ctx: EnrichContext = { categories: categories || [], knownMerchants };

    let result: ImportResult;

    let pdfUsedAI = false;
    if (fileType === 'csv') {
      const { headers, rows } = parseCSV(content);
      const autoMapping = autoDetectMapping(headers);
      const needsMapping = needsColumnMapping(autoMapping);
      
      if (needsMapping && !customMapping) {
        return new Response(
          JSON.stringify({
            success: true,
            needsMapping: true,
            columns: headers,
            previewRows: rows.slice(0, 5),
            autoMapping,
            transactions: [],
            totalCount: 0,
            duplicatesCount: 0,
            excludedCount: 0,
            reviewCount: 0,
          }),
          { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      // Sem mapeamento manual, needsColumnMapping já garantiu os três campos.
      const mapping = (customMapping || autoMapping) as CsvMapping;
      const transactions = csvRowsToRaw(rows, mapping).map(raw => enrich(raw, raw.originalRow, ctx));
      const checked = checkDuplicates(transactions, existing);

      result = {
        transactions: checked,
        ...summarize(checked),
        columns: headers,
        needsMapping: false,
        detectedBank: detectBank(content),
      };

    } else if (fileType === 'ofx') {
      const transactions = parseOFX(content).map(raw => enrich(raw, raw.originalRow, ctx));
      const checked = checkDuplicates(transactions, existing);

      result = {
        transactions: checked,
        ...summarize(checked),
        needsMapping: false,
        detectedBank: detectBank(content),
      };

    } else if (fileType === 'pdf') {
      console.log('Processing PDF file with AI extraction...');
      
      const pdfResult = await parsePDF(upload.bytes, ctx, token);
      pdfUsedAI = pdfResult.usedAI;
      
      if (pdfResult.error) {
        return new Response(
          JSON.stringify({
            success: false,
            error: pdfResult.error,
            pdfNotSupported: true
          }),
          { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }
      
      if (pdfResult.transactions.length === 0) {
        return new Response(
          JSON.stringify({
            success: false,
            error: 'Não foi possível identificar transações neste PDF. Verifique se é um extrato válido.',
            pdfNoTransactions: true
          }),
          { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }
      
      const checked = checkDuplicates(pdfResult.transactions, existing);

      result = {
        transactions: checked,
        ...summarize(checked),
        needsMapping: false,
        detectedBank: pdfResult.detectedBank,
      };

    } else {
      throw new Error(`Formato não suportado: ${fileType}`);
    }

    perf.count('rows', result.totalCount);
    if (fileType === 'pdf') perf.tag('used_ai', pdfUsedAI);
    console.log(`Parsed ${result.totalCount} transactions: ${result.duplicatesCount} duplicates, ${result.excludedCount} excluded, ${result.reviewCount} for review`);

    return new Response(
      JSON.stringify({
        success: true,
        ...result,
        categories: categories || [],
        fileHash
      }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );

  } catch (error) {
    // O detalhe técnico fica no log; o usuário recebe português.
    console.error('Error processing import file:', error);
    const { status, message } = toPublicError(error);
    return new Response(
      JSON.stringify({ success: false, error: message }),
      {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status
      }
    );
  }
}));
