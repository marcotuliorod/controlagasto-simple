import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { getSessionUser } from "@/lib/sessionUser";
import { toast } from "sonner";
import type { TransactionClassification } from "@/lib/bankPatterns";
import { messageFromInvokeError } from '@/lib/functionErrors';
import { importLabel, merchantKey, movementKind, splitSelected } from "@/lib/importSelection";

export interface ParsedTransaction {
  date: string;
  description: string;
  merchant: string;
  amount: number;
  type: 'debit' | 'credit';
  suggestedCategory?: {
    id: string | null;
    name: string;
    confidence: 'high' | 'medium' | 'low';
  };
  isDuplicate: boolean;
  duplicateReason?: string;
  originalRow?: number;
  selected?: boolean;
  categoryId?: string | null;
  /** Compra parcelada lida da descrição ("Parcela 3/10"). */
  installment?: { number: number; total: number };
}

// Extended transaction with classification for smart filtering
export interface ClassifiedTransaction extends ParsedTransaction {
  classification?: TransactionClassification;
  originalDescription?: string;
  documentNumber?: string;
  /** Crédito da fatura que não é pagamento: estorno (ver `markRefunds`). */
  refund?: boolean;
  /** Estorno casado com uma compra do mesmo arquivo: linha da outra ponta. */
  refundPair?: number;
}

export interface ImportResult {
  success: boolean;
  transactions: ClassifiedTransaction[];
  totalCount: number;
  duplicatesCount: number;
  excludedCount?: number;
  reviewCount?: number;
  columns?: string[];
  previewRows?: string[][];
  needsMapping: boolean;
  autoMapping?: Partial<ColumnMapping>;
  categories?: Array<{ id: string; name: string; icon: string; color: string }>;
  fileHash?: string;
  error?: string;
  alreadyImported?: boolean;
  pdfNotSupported?: boolean;
  detectedBank?: {
    name: string;
    code: string;
    displayName: string;
  } | null;
}

export interface ColumnMapping {
  date: number;
  description: number;
  amount: number;
  type?: number;
  balance?: number;
}

function getFileType(file: File): 'csv' | 'ofx' | 'pdf' | null {
  const extension = file.name.split('.').pop()?.toLowerCase();
  if (extension === 'csv') return 'csv';
  if (extension === 'ofx' || extension === 'qfx') return 'ofx';
  if (extension === 'pdf') return 'pdf';
  
  // Check MIME type
  if (file.type === 'text/csv' || file.type === 'application/csv') return 'csv';
  if (file.type === 'application/pdf') return 'pdf';
  
  return null;
}

/**
 * Limite de tamanho por tipo, em MB.
 *
 * O PDF tem limite menor porque, quando é escaneado, segue em base64 para a
 * IA. A function confere o mesmo teto (`MAX_BYTES` em process-import-file).
 *
 * Exportado para a zona de upload anunciar exatamente o número que o hook
 * cobra: ela dizia 10MB para tudo, e o PDF entre 5MB e 10MB só era recusado
 * depois de o usuário escolher o arquivo.
 */
export const MAX_FILE_SIZE_MB: Record<'csv' | 'ofx' | 'pdf', number> = {
  csv: 10,
  ofx: 10,
  pdf: 5,
};

/** O mesmo limite indexado pela extensão, que é o que a zona de upload vê. */
export const MAX_FILE_SIZE_MB_BY_EXTENSION: Record<string, number> = {
  '.csv': MAX_FILE_SIZE_MB.csv,
  '.ofx': MAX_FILE_SIZE_MB.ofx,
  '.qfx': MAX_FILE_SIZE_MB.ofx,
  '.pdf': MAX_FILE_SIZE_MB.pdf,
};

/**
 * Conta da importação quando a pessoa não escolheu nenhuma: usa a conta com o
 * nome do banco detectado ou cria uma. Fatura vira cartão de crédito.
 */
async function resolveAccountFromBank(
  userId: string,
  bank: ImportResult['detectedBank'],
  isCard: boolean,
): Promise<string> {
  const name = bank?.displayName || 'Conta importada';
  const type = isCard ? 'credit_card' : 'checking';
  const fullName = isCard ? `${name} (cartão)` : name;

  const { data: existing, error: findError } = await supabase
    .from('accounts')
    .select('id')
    .eq('user_id', userId)
    .eq('name', fullName)
    .limit(1);
  if (findError) throw findError;
  if (existing && existing.length > 0) return existing[0].id;

  const { data: created, error: createError } = await supabase
    .from('accounts')
    .insert({ user_id: userId, name: fullName, type, icon: isCard ? '💳' : '🏦' })
    .select('id')
    .single();
  if (createError) throw createError;
  return created.id;
}

export function useImportTransactions() {
  const queryClient = useQueryClient();

  const processFile = useMutation({
    mutationFn: async ({
      file,
      mapping,
    }: {
      file: File;
      mapping?: ColumnMapping;
      /** A conta só importa na gravação; a leitura do arquivo não usa. */
      accountId?: string;
    }): Promise<ImportResult> => {
      const fileType = getFileType(file);
      if (!fileType) {
        throw new Error('Formato de arquivo não suportado. Use CSV, OFX ou PDF.');
      }

      const maxSizeMB = MAX_FILE_SIZE_MB[fileType];
      if (file.size > maxSizeMB * 1024 * 1024) {
        throw new Error(fileType === 'pdf'
          ? `PDF muito grande. O limite é ${maxSizeMB}MB. Tente exportar em CSV.`
          : `Arquivo muito grande. O limite é ${maxSizeMB}MB.`);
      }

      // Arquivo cru em multipart: base64 dentro de JSON inflava o upload em
      // um terço (plano de arquitetura, P9).
      const form = new FormData();
      form.append('file', file);
      form.append('fileType', fileType);
      if (mapping) form.append('mapping', JSON.stringify(mapping));

      const { data, error } = await supabase.functions.invoke('process-import-file', {
        body: form,
      });

      if (error) {
        throw new Error(
          await messageFromInvokeError(error, {
            source: 'process-import-file',
            timeout: 'O processamento demorou demais. Tente um arquivo menor ou exporte o extrato em CSV.',
            fallback: 'Não foi possível processar o arquivo. Tente novamente ou exporte o extrato em CSV.',
          }),
        );
      }
      if (!data?.success) {
        throw new Error(data?.error || 'Não foi possível processar o arquivo.');
      }

      return data as ImportResult;
    },
    onError: (error) => {
      console.error('Error processing file:', error);
      toast.error(error instanceof Error ? error.message : 'Erro ao processar arquivo');
    }
  });

  const importTransactions = useMutation({
    mutationFn: async ({
      transactions,
      accountId,
      detectedBank,
      fileHash,
      fileName,
      fileType,
      cardBill = false,
    }: {
      transactions: ClassifiedTransaction[];
      /** Vazio: a conta sai do banco detectado no arquivo. */
      accountId: string;
      detectedBank?: ImportResult['detectedBank'];
      fileHash: string;
      fileName: string;
      fileType: string;
      /** Fatura de cartão: a conta criada pelo banco vira cartão de crédito. */
      cardBill?: boolean;
    }) => {
      const { data: { user } } = await getSessionUser();
      if (!user) throw new Error('User not authenticated');

      const { expenses: chosenExpenses, movements: chosenMovements } = splitSelected(transactions);
      if (chosenExpenses.length + chosenMovements.length === 0) {
        throw new Error('Nenhuma transação selecionada para importar');
      }

      const targetAccountId = accountId || await resolveAccountFromBank(user.id, detectedBank, cardBill);

      const { data: session, error: sessionError } = await supabase
        .from('import_sessions')
        .insert({
          user_id: user.id,
          account_id: targetAccountId,
          file_name: fileName,
          file_type: fileType,
          file_hash: fileHash,
          status: 'processing',
          total_transactions: transactions.length,
          imported_transactions: 0,
          skipped_duplicates: transactions.filter(t => t.isDuplicate && t.selected !== true).length
        })
        .select()
        .single();

      if (sessionError) throw sessionError;

      const failSession = async (message: string, imported: number) => {
        await supabase
          .from('import_sessions')
          .update({ status: 'failed', error_message: message, imported_transactions: imported })
          .eq('id', session.id);
      };

      const BATCH_SIZE = 50;
      let importedCount = 0;

      for (let i = 0; i < chosenExpenses.length; i += BATCH_SIZE) {
        const batch = chosenExpenses.slice(i, i + BATCH_SIZE);
        const rows = batch.map(tx => ({
          user_id: user.id,
          date: tx.date,
          merchant: tx.merchant || tx.description.substring(0, 100),
          amount: tx.amount,
          category_id: tx.categoryId || tx.suggestedCategory?.id || null,
          account_id: targetAccountId,
          source: 'import',
          import_session_id: session.id,
          notes: tx.description !== tx.merchant ? tx.description : null,
          installment_number: tx.installment?.number ?? null,
          installment_total: tx.installment?.total ?? null,
        }));

        const { error: insertError } = await supabase.from('expenses').insert(rows);
        if (insertError) {
          await failSession(insertError.message, importedCount);
          throw insertError;
        }
        importedCount += batch.length;
      }

      if (chosenMovements.length > 0) {
        const rows = chosenMovements.map(tx => ({
          user_id: user.id,
          account_id: targetAccountId,
          import_session_id: session.id,
          date: tx.date,
          amount: tx.amount,
          kind: movementKind(tx)!,
          description: (tx.merchant || tx.description).substring(0, 200),
        }));
        const { error: movementError } = await supabase.from('money_movements').insert(rows);
        if (movementError) {
          await failSession(movementError.message, importedCount);
          throw movementError;
        }
        importedCount += rows.length;
      }

      // Categoria trocada à mão vira regra: a próxima importação já acerta.
      const learned = new Map<string, string>();
      chosenExpenses.forEach(tx => {
        const key = merchantKey(tx.merchant || '');
        if (tx.categoryId && key) learned.set(key, tx.categoryId);
      });
      if (learned.size > 0) {
        const { error: ruleError } = await supabase.from('merchant_rules').upsert(
          [...learned].map(([merchant_key, category_id]) => ({ user_id: user.id, merchant_key, category_id })),
          { onConflict: 'user_id,merchant_key' },
        );
        // A importação já foi gravada; perder a regra só piora a próxima sugestão.
        if (ruleError) console.warn('Não foi possível salvar as regras de categoria:', ruleError);
      }

      await supabase
        .from('import_sessions')
        .update({
          status: 'completed',
          completed_at: new Date().toISOString(),
          imported_transactions: importedCount
        })
        .eq('id', session.id);

      return {
        importedCount,
        expensesCount: chosenExpenses.length,
        movementsCount: chosenMovements.length,
        sessionId: session.id,
        accountId: targetAccountId,
      };
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ['expenses'] });
      queryClient.invalidateQueries({ queryKey: ['money_movements'] });
      queryClient.invalidateQueries({ queryKey: ['cycle_summary'] });
      queryClient.invalidateQueries({ queryKey: ['accounts'] });
      toast.success(`Importado: ${importLabel(data.expensesCount, data.movementsCount)}.`);
    },
    onError: (error) => {
      console.error('Error importing transactions:', error);
      toast.error(error instanceof Error ? error.message : 'Erro ao importar transações');
    }
  });

  const savedMappings = useQuery({
    queryKey: ['import-mappings'],
    queryFn: async () => {
      const { data: { user } } = await getSessionUser();
      if (!user) return [];

      const { data, error } = await supabase
        .from('import_mappings')
        .select('*')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false });

      if (error) throw error;
      return data || [];
    }
  });

  const saveMapping = useMutation({
    mutationFn: async ({ 
      bankName, 
      mapping 
    }: { 
      bankName: string; 
      mapping: ColumnMapping;
    }) => {
      const { data: { user } } = await getSessionUser();
      if (!user) throw new Error('User not authenticated');

      // First try to find existing mapping
      const { data: existing } = await supabase
        .from('import_mappings')
        .select('id')
        .eq('user_id', user.id)
        .eq('bank_name', bankName)
        .single();

      if (existing) {
        const { error } = await supabase
          .from('import_mappings')
          .update({ mapping: JSON.parse(JSON.stringify(mapping)) })
          .eq('id', existing.id);
        if (error) throw error;
      } else {
        const { error } = await supabase
          .from('import_mappings')
          .insert([{
            user_id: user.id,
            bank_name: bankName,
            mapping: JSON.parse(JSON.stringify(mapping))
          }]);
        if (error) throw error;
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['import-mappings'] });
      toast.success('Mapeamento salvo com sucesso!');
    }
  });

  return { 
    processFile, 
    importTransactions, 
    savedMappings, 
    saveMapping,
    getFileType
  };
}
