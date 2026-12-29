// Backup files: whole projects as text, to keep somewhere safe or open in another browser.
// A file may come from anyone, so nothing in it is used without being checked.

import { COUNTRIES } from "./countries";
import { isRecord, isText, records } from "./guards";
import { rowId } from "./keywords";
import { readWeights, type Weights } from "./priority";
import { readBingRow, readRow, type BingRow, type Row } from "./research-list";

const APP = "keyword-research";
/** Raise this when older versions of the app couldn't read the file. */
const VERSION = 1;
const MAX_NAME = 60; // As in the form.

export interface ProjectBackup {
  name: string;
  notes: string;
  reportIntro: string;
  weights: Weights;
  rows: Row[];
  bingRows: BingRow[];
}

export const writeBackup = (projects: ProjectBackup[], savedAt: Date) => JSON.stringify({ app: APP, version: VERSION, savedAt: savedAt.toISOString(), projects });

export interface Restored {
  projects: ProjectBackup[];
  /** Keywords left out because they couldn't be read. */
  skipped: number;
}

const isCountry = (code: string) => COUNTRIES.some((c) => c.code === code);

/** Reads a list, giving each row the id this app would, so a keyword can't appear twice or under another's name. */
function readRows<T extends { id: string; keyword: string; country: string }>(v: unknown, read: (item: unknown) => T | null): { items: T[]; skipped: number } {
  const saved = Array.isArray(v) ? v : [];
  const readable = saved.map(read).filter((row): row is T => row !== null && isCountry(row.country));
  const byId = new Map(readable.map((row) => [rowId(row.keyword, row.country), row]));
  return { items: [...byId].map(([id, row]) => ({ ...row, id })), skipped: saved.length - readable.length };
}

/** Throws an error that says what's wrong when the file isn't a backup. */
export function readBackup(text: string): Restored {
  let file: unknown;
  try {
    file = JSON.parse(text.replace(/^\uFEFF/, ""));
  } catch {
    file = null;
  }
  if (!isRecord(file) || file.app !== APP) throw new Error("That isn't a backup from this app. To add keywords from a CSV file, use “Import a list”.");
  if (typeof file.version !== "number" || file.version > VERSION) throw new Error("That backup was made by a newer version of this app. Reload the page and try again.");
  let skipped = 0;
  const projects = records(file.projects).map((p): ProjectBackup => {
    const [rows, bingRows] = [readRows(p.rows, readRow), readRows(p.bingRows, readBingRow)];
    skipped += rows.skipped + bingRows.skipped;
    return {
      name: isText(p.name) ? p.name.trim().slice(0, MAX_NAME) : "Restored project",
      notes: isText(p.notes) ? p.notes : "",
      reportIntro: isText(p.reportIntro) ? p.reportIntro : "",
      weights: readWeights(p.weights),
      rows: rows.items,
      bingRows: bingRows.items,
    };
  });
  if (!projects.length) throw new Error("That backup has no projects in it.");
  return { projects, skipped };
}
