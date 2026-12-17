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
