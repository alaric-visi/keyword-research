// Adding keywords to the open project without looking them up.

import type { ImportedKeyword } from "../../core/import-keywords";
import { plural, rowId } from "../../core/keywords";
import { newRow } from "../../core/research-list";
import { currentProject } from "../../store/projects";
import { setStatus } from "../../ui/status";
import { rows, saveRows } from "./lists";

type Addition = Pick<ImportedKeyword, "keyword"> & Partial<ImportedKeyword>;

interface Added {
  added: number;
  known: number;
}

/** Fills gaps in keywords the project already has; figures it already has are kept. */
export function addKeywords(additions: Addition[], country: string): Added {
  let added = 0;
  for (const { keyword, tags = [], ...more } of additions) {
    const place = more.country ?? country;
    const id = rowId(keyword, place);
    const existing = rows.get(id);
    const row = existing ?? newRow(keyword, place);
    row.volume ??= more.volume ?? null;
    row.cpc ??= more.cpc ?? null;
    row.competition ??= more.competition ?? null;
    row.intent ??= more.intent ?? null;
    row.note ||= more.note ?? "";
    row.tags = [...new Set([...row.tags, ...tags])];
    rows.set(id, row);
    if (!existing) added++;
  }
  saveRows();
  return { added, known: additions.length - added };
}

export const describeAdded = ({ added, known }: Added) => `Added ${plural(added, "keyword")} to “${currentProject().name}”.${known ? ` ${plural(known, "was", "were")} already there.` : ""}`;

/** Adds keywords found on another tab, and says so. */
export function addFromTab(keywords: string[], country: string): void {
  const result = addKeywords(keywords.map((keyword) => ({ keyword })), country);
  setStatus(`${describeAdded(result)} See them on Volumes and Plan.`, "ok");
}
