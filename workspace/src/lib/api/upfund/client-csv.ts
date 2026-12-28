// Reads the original's client import file: two columns, externalRef and displayName, up to 500 rows. Same rules as the original's own importer.
export interface ClientCsvRow { rowNumber: number; externalRef: string; displayName: string }

function records(text: string): string[][] {
  const out: string[][] = [];
  let row: string[] = [], cell = "", quoted = false, closed = false;
  const endCell = () => { row.push(cell); cell = ""; closed = false; };
  const endRow = () => { endCell(); out.push(row); row = []; };
  for (let i = 0; i < text.length; i += 1) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i += 1; } else if (c === '"') { quoted = false; closed = true; } else cell += c;
    } else if (c === '"') { if (cell.trim() || closed) throw new Error("There is a stray quotation mark in the file."); cell = ""; quoted = true; }
    else if (c === ",") endCell();
    else if (c === "\n" || c === "\r") { if (c === "\r" && text[i + 1] === "\n") i += 1; endRow(); }
    else if (closed && c?.trim()) throw new Error("There is text after a quoted value.");
    else if (!closed) cell += c;
  }
  if (quoted) throw new Error("A quoted value is never closed.");
  if (cell || row.length) endRow();
  return out.filter((r) => r.some((v) => v.trim()));
}
export function readClientCsv(source: string): ClientCsvRow[] {
  if (source.length > 2_000_000) throw new Error("The file must be 2 MB or smaller.");
  const [head, ...rows] = records(source.replace(/^\uFEFF/, ""));
  if (!head || head.length !== 2 || head[0]?.trim().toLowerCase() !== "externalref" || head[1]?.trim().toLowerCase() !== "displayname") throw new Error("The first line must be externalRef,displayName.");
  if (!rows.length) throw new Error("The file has no clients in it.");
  if (rows.length > 500) throw new Error("Import up to 500 clients at a time.");
  return rows.map((r, i) => {
    if (r.length !== 2) throw new Error(`Row ${i + 2} must have exactly two columns.`);
    return { rowNumber: i + 2, externalRef: (r[0] ?? "").trim(), displayName: (r[1] ?? "").trim() };
  });
}
