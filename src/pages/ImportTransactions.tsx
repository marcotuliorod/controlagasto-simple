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
import { ArrowLeft, FileSpreadsheet, Loader2 } from "lucide-react";
import { triggerCelebration } from "@/components/feedback/Celebration";

const LAST_IMPORT_ACCOUNT_KEY = 'import-last-account-id';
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

  /*
   * Conta de destino padrão. Antes era `accounts[0]` — por ordem de criação,
   * a "Dinheiro" que o banco cria sozinho para todo usuário novo. Extrato e
   * fatura nunca são da carteira, então o import ia parar na conta errada a
   * menos que a pessoa reparasse no seletor. Ordem de preferência: a última
   * conta usada aqui, a conta mais recente que não é carteira (a que a pessoa
   * cadastrou no onboarding), e só então a primeira.
   */
  useEffect(() => {
    if (!accounts || accounts.length === 0 || accountId) return;
    const lastUsed = localStorage.getItem(LAST_IMPORT_ACCOUNT_KEY);
    const remembered = accounts.find((a) => a.id === lastUsed);
    const notWallet = [...accounts].reverse().find((a) => a.type !== 'wallet');
    setAccountId((remembered ?? notWallet ?? accounts[0]).id);
  }, [accounts, accountId]);

  useEffect(() => {
    if (accountId) localStorage.setItem(LAST_IMPORT_ACCOUNT_KEY, accountId);
  }, [accountId]);

  const handleFileSelect = async (file: File) => {
    setSelectedFile(file);

    try {
      const result = await processFile.mutateAsync({ file, accountId });

      if (result.needsMapping) {
        setColumns(result.columns || []);
        setPreviewRows(result.previewRows || []);
        setAutoMapping(result.autoMapping || {});
        setStep('mapping');
      } else {
        setTransactions(result.transactions.map(t => ({ ...t, selected: t.classification === 'expense' && !t.isDuplicate })));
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
        accountId
      });

      setTransactions(result.transactions.map(t => ({ ...t, selected: t.classification === 'expense' && !t.isDuplicate })));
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

    const result = await importTransactions.mutateAsync({
      transactions,
      accountId,
      fileHash,
      fileName: selectedFile.name,
      fileType: getFileType(selectedFile) || 'csv'
    });

    triggerCelebration("achievement");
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
      <div className="flex items-center gap-4">
        <Button variant="ghost" size="icon" onClick={() => navigate(-1)} aria-label="Voltar">
          <ArrowLeft className="h-5 w-5" />
        </Button>
        <div>
          <h1 className="text-2xl font-bold">Importar Transações</h1>
          <p className="text-muted-foreground">Importe extratos bancários ou faturas de cartão</p>
        </div>
      </div>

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
          <CardHeader>
            <CardTitle>Revisar Transações</CardTitle>
            <CardDescription>
              Verifique os dados e faça ajustes antes de importar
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

            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={handleReset}>Cancelar</Button>
              <Button onClick={() => setStep('summary')}>
                Continuar para Resumo
              </Button>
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
