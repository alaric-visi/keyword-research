// The open project's two keyword lists, kept in the browser between visits.

import { createEvent } from "../../core/event";
import { plural } from "../../core/keywords";
import { readBingRow, readRow } from "../../core/research-list";
import { listKey, projectOpened } from "../../store/projects";
import { createSharedList, type SharedList } from "../../store/shared-list";
import { showNotice } from "../../ui/status";

const seodataList = createSharedList(() => listKey("kx.rows"), readRow);
const bingList = createSharedList(() => listKey("kx.bingRows"), readBingRow);
export const rows = seodataList.items;
export const bingRows = bingList.items;
export const listsChanged = createEvent();

/** Whether a list covers more than one country, so each row needs to say which. */
export const severalCountries = (list: Map<string, { country: string }>) => new Set([...list.values()].map((r) => r.country)).size > 1;

function load(): void {
  const saved = seodataList.load();
  const savedBing = bingList.load();
  const skipped = saved.skipped + savedBing.skipped;
  if (!skipped) return;
  const kept = saved.backedUp && savedBing.backedUp;
  showNotice(
    `${plural(skipped, "saved entry", "saved entries")} couldn't be read and ${skipped === 1 ? "was" : "were"} left out. ${
      kept ? "A copy of the original data is still in this browser." : "There was no room to keep a copy, so your next search will replace them."
    }`,
  );
}

let saveFailed = false;
function save(list: Pick<SharedList<unknown>, "save">): void {
  const ok = list.save();
  if (!ok && !saveFailed) {
    showNotice("Your browser couldn't save the research list, because its storage is full or blocked. Open Projects and make a backup before you close this tab.");
  }
  saveFailed = !ok;
  listsChanged.emit();
}

/** Call these after changing a list. */
export const saveRows = () => save(seodataList);
export const saveBingRows = () => save(bingList);

/** Takes in changes to the open project's lists made in another tab. */
export function pullLists(): void {
  seodataList.pull();
  bingList.pull();
  listsChanged.emit();
}

/** Whether this is where one of the open project's lists is saved. */
export const isListKey = (key: string) => key === listKey("kx.rows") || key === listKey("kx.bingRows");

export function initLists(): void {
  load();
  projectOpened.on(() => {
    load();
    listsChanged.emit();
  });
}
