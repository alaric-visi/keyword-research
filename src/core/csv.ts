export type CsvValue = string | number | boolean | null | undefined;

export function csvCell(v: CsvValue): string {
  let s = v === null || v === undefined ? "" : String(v);
  if (typeof v === "string" && /^[=+\-@\t\r]/.test(s)) s = `'${s}`; // Stop spreadsheets treating text as formulas.
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export const toCsv = (header: string[], rows: CsvValue[][]) => [header, ...rows].map((row) => row.map(csvCell).join(",")).join("\n");
