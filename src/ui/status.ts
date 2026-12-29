// The status line, the notice bar, and whether something is running.

import { createEvent } from "../core/event";
import { isCancelled, messageOf } from "../core/http";
import { $ } from "./dom";

type Kind = "info" | "ok" | "error";

let busy = false;
let run = new AbortController();

export const isBusy = () => busy;
export const busyChanged = createEvent<[boolean]>();

export function setStatus(message: string, kind: Kind = "info"): void {
  $("status").textContent = message;
  $("status").className = `status ${message ? kind : ""}`;
}

/** Shows why something failed. Cancelling isn't an error. */
export const setFailure = (err: unknown, explain: (err: unknown) => string = messageOf) =>
  setStatus(explain(err), isCancelled(err) ? "info" : "error");

function setBusy(now: boolean): void {
  busy = now;
  $("cancelBtn").hidden = !now;
  document.body.classList.toggle("busy", now); // Sets the empty screen moving.
  busyChanged.emit(now);
}

/** Runs `work` with the busy state on. Its signal is aborted when the visitor presses Cancel, and if the work fails, to stop whatever is left of it. */
export async function whileBusy<T>(work: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const own = (run = new AbortController());
  setBusy(true);
  try {
    return await work(own.signal);
  } catch (err) {
    own.abort();
    throw err;
  } finally {
    setBusy(false);
  }
}

/** A message that stays put, unlike the status line, for problems with the saved list. */
export function showNotice(text: string): void {
  $("noticeText").textContent = text;
  $("notice").hidden = false;
}

export function initStatus(): void {
  $("cancelBtn").addEventListener("click", () => run.abort());
  $("noticeClose").addEventListener("click", () => ($("notice").hidden = true));
}
