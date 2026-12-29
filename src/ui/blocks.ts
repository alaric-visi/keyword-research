// Turns a written document, such as a brief or a report, into part of the page.

import type { Block } from "../core/brief";
import { h } from "./dom";

export function toElement(block: Block): HTMLElement {
  if (block.kind === "table") {
    const row = (tag: "th" | "td", cells: string[]) => h("tr", {}, ...cells.map((textContent) => h(tag, { textContent })));
    return h("div", { className: "brief-table" }, h("table", {}, h("thead", {}, row("th", block.head)), h("tbody", {}, ...block.rows.map((r) => row("td", r)))));
  }
  if (block.kind === "list") return h("ul", {}, ...block.items.map((textContent) => h("li", { textContent })));
  return h(({ title: "h3", heading: "h4", text: "p" } as const)[block.kind], { textContent: block.text });
}

/** Copies headings and tables as well as text, so they survive in Word and Google Docs. Returns false when the browser blocks it. */
export async function copyDocument(page: HTMLElement, plain: string): Promise<boolean> {
  const as = (type: string, text: string) => ({ [type]: new Blob([text], { type }) });
  try {
    await navigator.clipboard.write([new ClipboardItem({ ...as("text/html", page.innerHTML), ...as("text/plain", plain) })]);
    return true;
  } catch {
    return false;
  }
}
