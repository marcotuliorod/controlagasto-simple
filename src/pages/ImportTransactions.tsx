import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { FileUploadZone } from "@/components/import/FileUploadZone";
import { ColumnMapper } from "@/components/import/ColumnMapper";
import { TransactionFilterTabs } from "@/components/import/TransactionFilterTabs";
import { TransferReviewDialog } from "@/components/import/TransferReviewDialog";
import { BankDetectionBadge } from "@/components/import/BankDetectionBadge";
import { ImportSummary } from "@/components/import/ImportSummary";
import { useImportTransactions, ClassifiedTransaction, ColumnMapping } from "@/hooks/useImportTransactions";
import { useAccounts } from "@/hooks/useAccounts";
import { FileSpreadsheet, Loader2 } from "lucide-react";
import { LargeTitle } from "@/components/ios";
import { isCardBill, markRefunds, selectedByDefault } from "@/lib/importSelection";

const LAST_IMPORT_ACCOUNT_KEY = 'import-last-account-id';
/** Valor do seletor para "criar/usar a conta do banco detectado no arquivo". */
const AUTO_ACCOUNT = 'auto';
// Simplified bank info from API (without patterns regex)
interface DetectedBankInfo {
  name: string;
  code: string;
  displayName: string;
}

type Step = 'upload' | 'mapping' | 'preview' | 'summary';

export default function ImportTransactions() {
  const navigate = useNavigate();
  const { processFile, importTransactions, savedMappings, saveMapping, getFileType } = useImportTransactions();
  const { accounts = [], isLoading: isLoadingAccounts } = useAccounts();

  const [step, setStep] = useState<Step>('upload');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [accountId, setAccountId] = useState<string>('');
  const [transactions, setTransactions] = useState<ClassifiedTransaction[]>([]);
  const [categories, setCategories] = useState<Array<{ id: string; name: string; icon: string; color: string }>>([]);
  const [columns, setColumns] = useState<string[]>([]);
  const [previewRows, setPreviewRows] = useState<string[][]>([]);
  const [autoMapping, setAutoMapping] = useState<Partial<ColumnMapping>>({});
  const [fileHash, setFileHash] = useState<string>('');
  const [detectedBank, setDetectedBank] = useState<DetectedBankInfo | null>(null);
  const [showTransferReview, setShowTransferReview] = useState(false);
  const [cardBill, setCardBill] = useState(false);

  /** Prévia pronta: estornos da fatura casados e seleção padrão aplicada. */
  const preparePreview = (file: File, rows: ClassifiedTransaction[]) => {
    const accountType = accounts.find((a) => a.id === accountId)?.type;
    const bill = isCardBill(file.name, rows, accountType);
    setCardBill(bill);
    return markRefunds(rows, bill).map((t) => ({ ...t, selected: selectedByDefault(t) }));
  };

  /*
   * Conta de destino padrão: a última usada aqui; sem ela, a conta do banco
   * detectado no arquivo (criada na hora se ainda não existir). Antes caía na
   * primeira conta, a "Dinheiro" que todo usuário novo ganha, e extrato nunca
   * é da carteira.
   */
  useEffect(() => {
    if (isLoadingAccounts || accountId) return;
    const lastUsed = localStorage.getItem(LAST_IMPORT_ACCOUNT_KEY);
    const remembered = accounts.find((a) => a.id === lastUsed);
    setAccountId(remembered?.id ?? AUTO_ACCOUNT);
  }, [accounts, accountId, isLoadingAccounts]);

  useEffect(() => {
    if (accountId && accountId !== AUTO_ACCOUNT) localStorage.setItem(LAST_IMPORT_ACCOUNT_KEY, accountId);
  }, [accountId]);

  const handleFileSelect = async (file: File) => {
    setSelectedFile(file);

    try {
      const result = await processFile.mutateAsync({ file });

      if (result.needsMapping) {
        setColumns(result.columns || []);
        setPreviewRows(result.previewRows || []);
        setAutoMapping(result.autoMapping || {});
        setStep('mapping');
      } else {
        setTransactions(preparePreview(file, result.transactions));
        setCategories(result.categories || []);
        setFileHash(result.fileHash || '');
        setDetectedBank(result.detectedBank || null);
        setStep('preview');
      }
    } catch {
      // O toast com a mensagem já sai do onError do hook. O que falta aqui é
      // liberar a zona de upload: sem isto o card do arquivo ficava preso na
      // tela até clicar no X, e a rejeição subia como unhandled rejection.
      setSelectedFile(null);
    }
  };

  const handleMappingComplete = async (mapping: ColumnMapping, saveName?: string) => {
    try {
      if (saveName) {
        await saveMapping.mutateAsync({ bankName: saveName, mapping });
      }

      const result = await processFile.mutateAsync({
        file: selectedFile!,
        mapping,
      });

      setTransactions(preparePreview(selectedFile!, result.transactions));
      setCategories(result.categories || []);
      setFileHash(result.fileHash || '');
      setDetectedBank(result.detectedBank || null);
      setStep('preview');
    } catch {
      // Fica na tela de mapeamento de propósito: o usuário acabou de montar as
      // colunas e só precisa corrigir o que o toast apontou.
    }
  };

  const handleTransferDecisions = (decisions: Array<{ originalRow: number; decision: 'expense' | 'ignore' }>) => {
    const updated = transactions.map(t => {
      const decision = decisions.find(d => d.originalRow === t.originalRow);
      if (decision) {
        return {
          ...t,
          classification: decision.decision === 'expense' ? 'expense' as const : 'ignore' as const,
          selected: decision.decision === 'expense'
        };
      }
      return t;
    });
    setTransactions(updated);
  };

  const handleImport = async () => {
    if (!selectedFile) return;

    await importTransactions.mutateAsync({
      transactions,
      accountId: accountId === AUTO_ACCOUNT ? '' : accountId,
      detectedBank,
      fileHash,
      fileName: selectedFile.name,
      fileType: getFileType(selectedFile) || 'csv',
      cardBill,
    });

    setTimeout(() => {
      navigate('/expenses');
    }, 1500);
  };

  const handleReset = () => {
    setStep('upload');
    setSelectedFile(null);
    setTransactions([]);
    setColumns([]);
    setPreviewRows([]);
    setDetectedBank(null);
  };

  const transfersForReview = transactions.filter(t => t.classification === 'transfer' && !t.isDuplicate);

  return (
    <div className="container max-w-4xl py-6 space-y-6">
      <LargeTitle className="px-1" title="Importar" subtitle="Extrato do banco ou fatura do cartão" />

      {step === 'upload' && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <FileSpreadsheet className="h-5 w-5" />
              Upload do Arquivo
            </CardTitle>
            <CardDescription>
              Selecione um arquivo CSV, OFX ou PDF do seu banco
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            <div className="space-y-2">
              <Label htmlFor="import-account">Conta de destino</Label>
              <Select value={accountId} onValueChange={setAccountId}>
                <SelectTrigger id="import-account">
                  <SelectValue placeholder="Selecione uma conta..." />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={AUTO_ACCOUNT}>🏦 Pelo banco do arquivo</SelectItem>
                  {accounts.map(acc => (
                    <SelectItem key={acc.id} value={acc.id}>
                      {acc.icon} {acc.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <FileUploadZone
              onFileSelect={handleFileSelect}
              selectedFile={selectedFile}
              onClear={() => setSelectedFile(null)}
              isLoading={processFile.isPending}
              acceptedFormats={['.csv', '.ofx', '.qfx', '.pdf']}
            />

            {processFile.isPending && (
              <div className="flex flex-col items-center justify-center gap-2 py-4">
                <Loader2 className="h-5 w-5 animate-spin" />
                <span>Processando arquivo...</span>
                {selectedFile?.name.toLowerCase().endsWith('.pdf') && (
                  <span className="text-sm text-muted-foreground">
                    PDFs podem levar até 1 minuto para processar com IA...
                  </span>
                )}
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {step === 'mapping' && (
        <ColumnMapper
          columns={columns}
          previewRows={previewRows}
          autoMapping={autoMapping}
          savedMappings={savedMappings.data?.map(m => ({
            bank_name: m.bank_name,
            mapping: m.mapping as unknown as ColumnMapping
          }))}
          onMappingComplete={handleMappingComplete}
          onCancel={handleReset}
        />
      )}

      {step === 'preview' && (
        <Card>
          <CardHeader className="text-center">
            <CardTitle>Revisar transações</CardTitle>
            <CardDescription>
              Confira o que entra como gasto e como entrada antes de importar
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            {detectedBank && (
              <BankDetectionBadge bank={detectedBank} />
            )}

            <TransactionFilterTabs
              transactions={transactions}
              categories={categories}
              onTransactionsChange={setTransactions}
              onOpenTransferReview={() => setShowTransferReview(true)}
            />

            {/* Em coluna: lado a lado, "Cancelar" saía da tela em 360 pt. */}
            <div className="flex flex-col gap-2">
              <Button className="w-full" onClick={() => setStep('summary')}>
                Continuar para Resumo
              </Button>
              <Button variant="ghost" className="w-full" onClick={handleReset}>Cancelar</Button>
            </div>
          </CardContent>
        </Card>
      )}

      {step === 'summary' && selectedFile && (
        <ImportSummary
          transactions={transactions}
          categories={categories}
          fileName={selectedFile.name}
          onImport={handleImport}
          onBack={() => setStep('preview')}
          isImporting={importTransactions.isPending}
        />
      )}

      <TransferReviewDialog
        open={showTransferReview}
        onOpenChange={setShowTransferReview}
        transfers={transfersForReview}
        onDecisions={handleTransferDecisions}
      />
    </div>
  );
}
