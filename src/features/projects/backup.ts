// Saving projects to a file, and bringing them back.

import { readBackup, writeBackup, type ProjectBackup } from "../../core/backup";
import { plural } from "../../core/keywords";
import { readBingRow, readRow } from "../../core/research-list";
import { allProjects, currentProject, listKey, restoreProjects, type Project } from "../../store/projects";
import { local, readList, safeGet } from "../../store/storage";
import { $ } from "../../ui/dom";
import { downloadText, fileName } from "../../ui/download";
import { busyChanged, isBusy, setStatus } from "../../ui/status";
import { bingRows, rows } from "./lists";

/** Browsers give a site about 5 MB of storage, so a bigger file couldn't be restored. */
const MAX_BYTES = 20_000_000;

const file = $<HTMLInputElement>("backupFile");
const message = $("backupStatus");

/** The open project comes from memory, so it can be saved even if the browser's storage is full. */
function contentsOf(project: Project): ProjectBackup {
  const { name, notes, reportIntro, weights } = project;
  const isOpen = project === currentProject();
  return {
    name, notes, reportIntro, weights,
    rows: isOpen ? [...rows.values()] : readList(safeGet(local, listKey("kx.rows", project)), readRow).items,
    bingRows: isOpen ? [...bingRows.values()] : readList(safeGet(local, listKey("kx.bingRows", project)), readBingRow).items,
  };
}

function save(projects: Project[], name: string): void {
  const now = new Date();
  downloadText(`${fileName(name)}-backup-${now.toISOString().slice(0, 10)}.json`, writeBackup(projects.map(contentsOf), now), "application/json");
  message.className = "hint ok";
  message.textContent = `Backed up ${projects.length === 1 ? `“${projects[0].name}”` : plural(projects.length, "project")}. Your browser has saved the file with your other downloads.`;
}

function fail(why: string): void {
  message.className = "hint warn";
  message.textContent = why;
}

async function restore(): Promise<void> {
  const chosen = file.files?.[0];
  if (!chosen) return;
  file.value = ""; // So the same file can be chosen again.
  if (chosen.size > MAX_BYTES) return fail("That file is too big to be a backup this browser could hold.");
  let text: string;
  try {
    text = await chosen.text();
  } catch {
    return fail("That file couldn't be read.");
  }
  try {
    const { projects, skipped } = readBackup(text);
    if (isBusy()) return fail("Something is still running. Try again when it has finished.");
    const names = restoreProjects(projects, !rows.size && !bingRows.size);
    if (!names) return fail("There isn't enough room in this browser for that backup, so nothing was restored. Deleting a project you no longer need makes room.");
    const left = skipped ? ` ${plural(skipped, "keyword")} couldn't be read and ${skipped === 1 ? "was" : "were"} left out.` : "";
    message.className = "hint ok";
    message.textContent = `Restored ${names.map((n) => `“${n}”`).join(", ")}.${left}`;
    setStatus(`Restored ${plural(names.length, "project")}.${left}`, "ok");
  } catch (err) {
    fail(err instanceof Error ? err.message : "That file couldn't be read.");
  }
}

export function initBackup(): void {
  $("backupOne").addEventListener("click", () => save([currentProject()], currentProject().name));
  $("backupAll").addEventListener("click", () => save(allProjects(), "all-projects"));
  file.addEventListener("change", () => void restore());
  busyChanged.on((busy) => (file.disabled = busy));
}
