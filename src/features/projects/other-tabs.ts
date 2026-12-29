// Keeps this browser tab up to date when the app is open in others.

import { isProjectsKey, leaveDeletedProject, pullProjects } from "../../store/projects";
import { busyChanged, isBusy } from "../../ui/status";
import { isListKey, pullLists } from "./lists";

/** Waits for anything running to finish, so its results can't land in another project. */
function leaveIfDeleted(): void {
  if (!isBusy()) leaveDeletedProject();
}

export function initOtherTabs(): void {
  // Browsers send this to every tab except the one that saved.
  addEventListener("storage", ({ key }) => {
    if (key === null) return; // Everything was cleared. This tab still has its copy.
    if (isListKey(key)) pullLists();
    if (!isProjectsKey(key)) return;
    pullProjects();
    leaveIfDeleted();
  });
  // A page brought back by the Back button missed whatever happened while it was away.
  addEventListener("pageshow", ({ persisted }) => {
    if (!persisted) return;
    pullProjects();
    pullLists();
    leaveIfDeleted();
  });
  // A moment later, because one job often follows straight on from another.
  busyChanged.on((busy) => !busy && setTimeout(leaveIfDeleted));
}
