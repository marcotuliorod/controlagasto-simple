/**
 * Leitura determinística de CSV e OFX, e os detalhes que a importação tira da
 * descrição (parcela). Saiu de `process-import-file/index.ts` para ter teste
 * Deno ao lado (PR 2 da redução de escopo).
 */

export interface RawRow {
  date: string; // YYYY-MM-DD
  description: string;
  /** Nome do estabelecimento quando o formato traz em campo próprio (OFX NAME). */
  name?: string;
  amount: number; // positivo
  type: 'debit' | 'credit';
}

export function parseCSV(content: string): { headers: string[]; rows: string[][] } {
  const lines = content.trim().split(/\r?\n/);
  if (lines.length < 2) {
    throw new Error('CSV file must have at least a header and one data row');
  }

  const firstLine = lines[0];
  let delimiter = ',';
  if (firstLine.includes(';') && !firstLine.includes(',')) {
    delimiter = ';';
  } else if (firstLine.includes('\t') && !firstLine.includes(',') && !firstLine.includes(';')) {
    delimiter = '\t';
  }

  const parseRow = (line: string): string[] => {
    const result: string[] = [];
    let current = '';
    let inQuotes = false;

    for (let i = 0; i < line.length; i++) {
      const char = line[i];
      if (char === '"') {
        if (inQuotes && line[i + 1] === '"') {
          current += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (char === delimiter && !inQuotes) {
        result.push(current.trim());
        current = '';
      } else {
        current += char;
      }
    }
    result.push(current.trim());
    return result;
  };

  const headers = parseRow(lines[0]).map((h) => h.toLowerCase().replace(/['"]/g, ''));
  const rows = lines.slice(1).map(parseRow).filter((row) => row.some((cell) => cell.trim()));
  return { headers, rows };
}

export function parseDate(dateStr: string): string | null {
  if (!dateStr) return null;

  // DD/MM/YYYY ou DD-MM-YYYY
  let match = dateStr.match(/(\d{1,2})[/-](\d{1,2})[/-](\d{4})/);
  if (match) {
    const [, day, month, year] = match;
    return `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
  }

  // YYYY-MM-DD ou YYYY/MM/DD
  match = dateStr.match(/(\d{4})[/-](\d{1,2})[/-](\d{1,2})/);
  if (match) {
    const [, year, month, day] = match;
    return `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
  }

  // DD/MM/YY
  match = dateStr.match(/(\d{1,2})[/-](\d{1,2})[/-](\d{2})/);
  if (match) {
    const [, day, month, yearShort] = match;
    const year = parseInt(yearShort) > 50 ? `19${yearShort}` : `20${yearShort}`;
    return `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
  }

  return null;
}

export function parseAmount(amountStr: string): number | null {
  if (!amountStr) return null;

  let cleaned = amountStr.replace(/[R$\s]/gi, '').trim();

  const isNegative = (cleaned.startsWith('(') && cleaned.endsWith(')')) || cleaned.startsWith('-');
  cleaned = cleaned.replace(/[()]/g, '').replace(/^-/, '');

  // Formato brasileiro: 1.234,56
  if (cleaned.includes(',') && cleaned.includes('.')) {
    cleaned = cleaned.replace(/\./g, '').replace(',', '.');
  } else if (cleaned.includes(',') && !cleaned.includes('.')) {
    const parts = cleaned.split(',');
    if (parts.length === 2 && parts[1].length <= 2) {
      cleaned = cleaned.replace(',', '.');
    } else {
      cleaned = cleaned.replace(/,/g, '');
    }
  }

  const amount = parseFloat(cleaned);
  if (isNaN(amount)) return null;

  return isNegative ? -Math.abs(amount) : Math.abs(amount);
}

export interface CsvMapping {
  date: number;
  description: number;
  amount: number;
  type?: number;
}

/** Linhas do CSV já mapeadas; linha sem data ou valor legível é descartada. */
export function csvRowsToRaw(rows: string[][], mapping: CsvMapping): Array<RawRow & { originalRow: number }> {
  const out: Array<RawRow & { originalRow: number }> = [];
  rows.forEach((row, index) => {
    const date = parseDate(row[mapping.date]);
    let amount = parseAmount(row[mapping.amount]);
    const description = row[mapping.description] || '';
    const typeStr = mapping.type !== undefined ? row[mapping.type] : '';

    if (!date || amount === null || amount === 0) return;

    let type: 'debit' | 'credit' = amount < 0 ? 'debit' : 'credit';
    if (typeStr) {
      const t = typeStr.toLowerCase();
      if (t.includes('déb') || t.includes('deb') || t === 'd') {
        type = 'debit';
        amount = Math.abs(amount);
      } else if (t.includes('créd') || t.includes('cred') || t === 'c') {
        type = 'credit';
        amount = Math.abs(amount);
      }
    }

    out.push({ date, description, amount: Math.abs(amount), type, originalRow: index + 2 });
  });
  return out;
}

export function parseOFX(content: string): Array<RawRow & { originalRow: number }> {
  const out: Array<RawRow & { originalRow: number }> = [];
  const stmttrnRegex = /<STMTTRN>([\s\S]*?)<\/STMTTRN>/gi;
  let match;
  let rowNum = 0;

  while ((match = stmttrnRegex.exec(content)) !== null) {
    rowNum++;
    const block = match[1];

    const getTag = (tag: string): string => {
      const tagMatch = block.match(new RegExp(`<${tag}>([^<\\n]+)`, 'i'));
      return tagMatch ? tagMatch[1].trim() : '';
    };

    const dateStr = getTag('DTPOSTED');
    const amount = parseFloat(getTag('TRNAMT')) || 0;
    const name = getTag('NAME');
    const memo = getTag('MEMO');
    const description = memo || name;

    if (dateStr.length < 8 || amount === 0) continue;

    out.push({
      date: `${dateStr.substring(0, 4)}-${dateStr.substring(4, 6)}-${dateStr.substring(6, 8)}`,
      description,
      name: name || undefined,
      amount: Math.abs(amount),
      type: amount < 0 ? 'debit' : 'credit',
      originalRow: rowNum,
    });
  }

  return out;
}

/**
 * Parcela escrita na descrição da fatura: "Parcela 3/10", "PARC 03/10",
 * "3 de 10" depois de "parc". Sem a palavra, só aceita "NN/NN" no fim da
 * descrição — e nunca um par que pareça data (o segundo número precisa ser
 * maior ou igual ao primeiro e no máximo 99, e o total ao menos 2).
 */
export function detectInstallment(description: string): { number: number; total: number } | null {
  const withWord = description.match(/parc(?:ela)?\.?\s*(\d{1,2})\s*(?:\/|de)\s*(\d{1,2})\b/i);
  const atEnd = description.match(/\s(\d{2})\/(\d{2})\s*$/);
  const m = withWord ?? atEnd;
  if (!m) return null;

  const number = parseInt(m[1], 10);
  const total = parseInt(m[2], 10);
  if (total < 2 || total > 99 || number < 1 || number > total) return null;
  return { number, total };
}

/** Chave da regra de categoria: minúsculas e espaço simples. */
export function merchantKey(merchant: string): string {
  return merchant.toLowerCase().replace(/\s+/g, ' ').trim().slice(0, 200);
}
