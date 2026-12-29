// The drawer for pasting a list of keywords or opening a file from another tool.

import { COUNTRIES } from "../../core/countries";
import { readImport, type Import } from "../../core/import-keywords";
import { plural, rowId } from "../../core/keywords";
import { setSource, showingBingVolumes } from "../../store/view";
import { $, option } from "../../ui/dom";
import { setupDrawer } from "../../ui/drawer";
import { fmtInt } from "../../ui/format";
import { isBusy, setStatus } from "../../ui/status";
import { getCountry } from "../country";
import { addKeywords, describeAdded } from "./add";
import { rows } from "./lists";

const MAX_BYTES = 5_000_000;

const text = $<HTMLTextAreaElement>("importText");
const file = $<HTMLInputElement>("importFile");
const country = $<HTMLSelectElement>("importCountry");
const button = $<HTMLButtonElement>("importAdd");

let found: Import = readImport("");

function describe({ keywords, duplicates, found: figures, notes }: Import): string {
  if (!keywords.length) return "";
  const known = keywords.filter((k) => rows.has(rowId(k.keyword, k.country ?? country.value))).length;
  return [
    `${plural(keywords.length, "keyword", undefined, fmtInt.format(keywords.length))}${figures.length ? `, with ${figures.join(" and ")}` : ""}.`,
    duplicates && `${plural(duplicates, "repeat")} removed.`,
    known && `${plural(known, "is", "are")} already in this project; only missing figures will be filled in.`,
    keywords.some((k) => k.country) && "Countries named in the file are used instead of the one above.",
    ...notes,
  ]
    .filter(Boolean)
    .join(" ");
}

function preview(): void {
  found = readImport(text.value);
  const { keywords } = found;
  $("importPreview").textContent = describe(found) || (text.value.trim() ? "No keywords found." : "");
  button.disabled = !keywords.length;
  button.textContent = keywords.length ? `Add ${plural(keywords.length, "keyword", undefined, fmtInt.format(keywords.length))}` : "Add keywords";
}

/** Google Keyword Planner saves files as UTF-16. */
async function readFile(chosen: File): Promise<string> {
  const bytes = new Uint8Array(await chosen.arrayBuffer());
  const wide = bytes[0] === 0xff && bytes[1] === 0xfe;
  return new TextDecoder(wide ? "utf-16le" : "utf-8").decode(bytes);
}

async function openFile(): Promise<void> {
  const chosen = file.files?.[0];
  if (!chosen) return;
  file.value = ""; // So the same file can be chosen again after a change.
  if (chosen.size > MAX_BYTES) return void ($("importPreview").textContent = "That file is over 5 MB. Split it into smaller files.");
  try {
    text.value = await readFile(chosen);
    preview();
  } catch {
    $("importPreview").textContent = "That file couldn't be read.";
  }
}

export function initImport(): void {
  const panel = setupDrawer("importPanel");
  country.append(...COUNTRIES.map((c) => option(c.code, c.name)));
  for (const open of document.querySelectorAll("[data-import]")) {
    open.addEventListener("click", () => {
      country.value = getCountry();
      preview();
      panel.showModal();
    });
  }
  for (const field of [text, country]) field.addEventListener("input", preview);
  file.addEventListener("change", () => void openFile());
  $("importForm").addEventListener("submit", (e) => {
    e.preventDefault();
    if (!found.keywords.length || isBusy()) return;
    const result = addKeywords(found.keywords, country.value);
    text.value = "";
    panel.close();
    if (showingBingVolumes()) setSource("seodata"); // Where the new keywords are listed.
    setStatus(describeAdded(result), "ok");
  });
}
