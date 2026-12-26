export function sanitizeCsvCell(cell: string | number): string {
  const raw = String(cell ?? '');
  const formulaTrigger =
    typeof cell !== 'number' && /^[=+\-@\t\r]/.test(raw) && !/^-\d+(?:\.\d+)?$/.test(raw);
  const safe = formulaTrigger ? `'${raw}` : raw;
  if (safe.includes(',') || safe.includes('"') || safe.includes('\n')) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function buildSelectedColumnsCsvData(
  headers: string[],
  rows: (string | number)[][]
): { csvText: string; rowCount: number } {
  const lines = [
    headers.map((h) => sanitizeCsvCell(h)).join(','),
    ...rows.map((r) => r.map((c) => sanitizeCsvCell(c)).join(',')),
  ];
  return {
    csvText: '\uFEFF' + lines.join('\n'),
    rowCount: rows.length,
  };
}

export function downloadCsvFile(
  filename: string,
  headers: string[],
  rows: (string | number)[][]
): void {
  const { csvText } = buildSelectedColumnsCsvData(headers, rows);
  const blob = new Blob([csvText], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export async function exportElementToPdf(
  element: HTMLElement,
  filename: string,
  orientation: 'portrait' | 'landscape' = 'portrait'
): Promise<void> {
  const [{ jsPDF }, html2canvasMod] = await Promise.all([
    import('jspdf'),
    import('html2canvas-pro'),
  ]);
  const html2canvas = html2canvasMod.default;
  if (typeof document !== 'undefined' && document.fonts?.ready) {
    await Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 1200))]);
  }
  const canvas = await html2canvas(element, {
    scale: 2,
    useCORS: true,
    backgroundColor: '#ffffff',
    onclone: (clonedDoc) => {
      clonedDoc.documentElement.setAttribute('dir', 'rtl');
      clonedDoc.documentElement.setAttribute('lang', 'fa');
      if (clonedDoc.body) {
        clonedDoc.body.style.direction = 'rtl';
        clonedDoc.body.style.fontFamily = "'Vazirmatn', Tahoma, sans-serif";
      }
    },
  });
  const pdf = new jsPDF({
    orientation,
    unit: 'mm',
    format: 'a4',
  });
  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  const margin = 8;
  const printableWidth = pageWidth - margin * 2;
  const imgHeightMm = (canvas.height * printableWidth) / canvas.width;
  const imgData = canvas.toDataURL('image/png', 0.96);

  if (imgHeightMm <= pageHeight - margin * 2) {
    pdf.addImage(imgData, 'PNG', margin, margin, printableWidth, imgHeightMm);
  } else {
    let remainingHeight = imgHeightMm;
    let positionY = margin;
    pdf.addImage(imgData, 'PNG', margin, positionY, printableWidth, imgHeightMm);
    remainingHeight -= pageHeight - margin * 2;
    while (remainingHeight > 0) {
      pdf.addPage();
      positionY -= pageHeight - margin * 2;
      pdf.addImage(imgData, 'PNG', margin, positionY, printableWidth, imgHeightMm);
      remainingHeight -= pageHeight - margin * 2;
    }
  }
  pdf.save(filename);
}

export function parseDelimitedTextRows(text: string): string[][] {
  const cleaned = text.replace(/^\uFEFF/, '');
  const rawLines = cleaned
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (rawLines.length === 0) return [];

  const first = rawLines[0];
  const delimiter =
    (first.match(/;/g)?.length ?? 0) > (first.match(/,/g)?.length ?? 0)
      ? ';'
      : first.includes('\t') && !first.includes(',')
      ? '\t'
      : ',';

  return rawLines.map((line) => {
    const cells: string[] = [];
    let current = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i += 1) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          current += '"';
          i += 1;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === delimiter && !inQuotes) {
        cells.push(current.trim());
        current = '';
      } else {
        current += ch;
      }
    }
    cells.push(current.trim());
    return cells;
  });
}

export async function parseSpreadsheetOrCsvRows(file: File): Promise<string[][]> {
  const lower = file.name.toLowerCase();
  if (lower.endsWith('.xlsx') || lower.endsWith('.xls')) {
    const XLSX = await import('xlsx');
    const buf = await file.arrayBuffer();
    const wb = XLSX.read(buf, { type: 'array' });
    const firstSheetName = wb.SheetNames[0];
    if (!firstSheetName) return [];
    const sheet = wb.Sheets[firstSheetName];
    const rawRows = XLSX.utils.sheet_to_json<(string | number | boolean | null)[]>(sheet, {
      header: 1,
      defval: '',
    });
    return rawRows
      .map((row) => row.map((cell) => String(cell ?? '').trim()))
      .filter((row) => row.some((c) => c.length > 0));
  }

  const text = await file.text();
  return parseDelimitedTextRows(text);
}

export async function exportAuditorPackXlsx(params: {
  filename: string;
  companyName: string;
  fiscalYear: string;
  sheets: { name: string; headers: string[]; rows: (string | number)[][] }[];
}): Promise<void> {
  const { filename, companyName, fiscalYear, sheets } = params;
  const XLSX = await import('xlsx');
  const wb = XLSX.utils.book_new();

  const coverRows: (string | number)[][] = [
    ['بسته جامع حسابرسی و ممیزی مالی — بیلیون حساب'],
    ['نام شرکت', companyName],
    ['سال مالی', fiscalYear],
    ['تاریخ صدور', new Date().toLocaleDateString('fa-IR')],
    ['تعداد کاربرگ‌ها', sheets.length],
  ];
  const coverWs = XLSX.utils.aoa_to_sheet(coverRows);
  XLSX.utils.book_append_sheet(wb, coverWs, 'مشخصات بسته');

  for (const s of sheets) {
    const safeName = s.name.replace(/[\\/?*[\]:]/g, ' ').trim().slice(0, 31) || 'گزارش';
    const aoa: (string | number)[][] = [s.headers, ...s.rows];
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    XLSX.utils.book_append_sheet(wb, ws, safeName);
  }

  XLSX.writeFile(wb, filename.endsWith('.xlsx') ? filename : `${filename}.xlsx`);
}
