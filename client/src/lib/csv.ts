type CsvCell = string | number | boolean | null | undefined;

function safeCell(value: CsvCell): string {
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  let text = value == null ? '' : String(value);
  // Prevent spreadsheet applications from evaluating exported values as formulas.
  const firstMeaningfulCharacter = text.trimStart()[0];
  if (firstMeaningfulCharacter && '=+-@'.includes(firstMeaningfulCharacter)) text = `'${text}`;
  return `"${text.replaceAll('"', '""')}"`;
}

export function toCsv(headers: readonly string[], rows: readonly (readonly CsvCell[])[]): string {
  return [headers, ...rows].map((row) => row.map(safeCell).join(',')).join('\r\n');
}

export function downloadCsv(filename: string, headers: readonly string[], rows: readonly (readonly CsvCell[])[]): void {
  if (typeof document === 'undefined' || typeof URL.createObjectURL !== 'function') return;
  const blob = new Blob([`\uFEFF${toCsv(headers, rows)}`], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.hidden = true;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}
