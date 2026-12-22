export interface CsvClientRow { rowNumber: number; externalRef: string; displayName: string; }

export function parseClientCsv(source: string): CsvClientRow[] {
  if (source.length > 2_000_000) throw new Error('CSV file must be 2 MB or smaller.');
  const text = source.replace(/^\uFEFF/, '');
  const records: string[][] = [];
  let record: string[] = [];
  let cell = '';
  let quoted = false;
  let afterQuote = false;
  for (let index = 0; index < text.length; index += 1) {
    const character = text[index];
    if (quoted) {
      if (character === '"' && text[index + 1] === '"') { cell += '"'; index += 1; }
      else if (character === '"') quoted = false;
      else cell += character;
    } else if (character === '"') {
      if (cell.length) throw new Error('Unexpected quote in CSV value.');
      quoted = true;
    } else if (character === ',') {
      record.push(cell); cell = ''; afterQuote = false;
    } else if (character === '\n' || character === '\r') {
      if (character === '\r' && text[index + 1] === '\n') index += 1;
      record.push(cell); records.push(record); record = []; cell = ''; afterQuote = false;
    } else if (afterQuote && !/\s/.test(character)) throw new Error('Unexpected character after a quoted CSV value.');
    else if (!afterQuote || !/\s/.test(character)) cell += character;
    if (character === '"' && !quoted) afterQuote = true;
  }
  if (quoted) throw new Error('CSV file has an unclosed quoted value.');
  if (cell.length || record.length) { record.push(cell); records.push(record); }
  const nonblank = records.filter((row) => row.some((value) => value.trim().length));
  const header = nonblank[0]?.map((value) => value.trim().toLowerCase());
  if (!header || header.length !== 2 || header[0] !== 'externalref' || header[1] !== 'displayname') throw new Error('CSV headers must be externalRef,displayName in that order.');
  const rows = nonblank.slice(1).map((row, index) => {
    if (row.length !== 2) throw new Error(`CSV row ${index + 2} must contain exactly two columns.`);
    return { rowNumber: index + 2, externalRef: row[0].trim(), displayName: row[1].trim() };
  });
  if (rows.length > 500) throw new Error('Import up to 500 clients at a time.');
  if (!rows.length) throw new Error('CSV file contains no client rows.');
  return rows;
}
