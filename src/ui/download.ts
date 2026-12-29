import { toCsv, type CsvValue } from "../core/csv";
import { h } from "./dom";

export function downloadText(name: string, text: string, type: string): void {
  const a = h("a", { href: URL.createObjectURL(new Blob([text], { type: `${type};charset=utf-8` })), download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/** Text as part of a file name. */
export const fileName = (text: string) => text.replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "") || "untitled";

/** The marker at the start makes Excel read accents correctly. */
export const downloadCsv = (name: string, header: string[], data: CsvValue[][]) =>
  downloadText(`${name}-${new Date().toISOString().slice(0, 10)}.csv`, `\uFEFF${toCsv(header, data)}`, "text/csv");
