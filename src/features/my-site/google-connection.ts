// Connecting to Google Search Console and disconnecting. Signing in happens on Google's own page.

import { createEvent } from "../../core/event";
import { CONNECT_URL, disconnectGoogle, explainGoogleError, getGoogleStatus, type GoogleStatus } from "../../sources/google";
import { forgetPositions } from "../../store/site-positions";
import { forgetSiteSearches } from "../../store/site-searches";
import { setSiteSource, setTab, view } from "../../store/view";
import { $ } from "../../ui/dom";
import { busyChanged, setFailure, setStatus } from "../../ui/status";
import { setReport } from "./results";

/** Null until the server has been asked. */
export let google: GoogleStatus | null = null;
export const connectionChanged = createEvent();

function update(status: GoogleStatus): void {
  google = status;
  $("googleEmail").textContent = status.email ?? "";
  connectionChanged.emit();
}

let asked: Promise<void> | null = null;
/** Asks the first time My site is opened, and again next time if that failed. */
export const checkConnection = () =>
  (asked ??= getGoogleStatus().then(
    (status) => {
      if (!status.available && view.siteSource === "google") setSiteSource("bing");
      update(status);
    },
    (err) => {
      asked = null;
      update({ available: false, email: null });
      if (view.siteSource === "google") setFailure(err, explainGoogleError);
    },
  ));

/** Google has ended the connection. Reports already on screen stay. */
export const connectionLost = () => update({ available: true, email: null });

async function disconnect(): Promise<void> {
  try {
    const cancelled = await disconnectGoogle();
    setReport("google", null);
    forgetPositions();
    forgetSiteSearches("Google");
    connectionLost();
    if (cancelled) setStatus("Disconnected from Google, and access cancelled.", "ok");
    else setStatus("Disconnected here, but Google couldn't be told. Remove this app's access at myaccount.google.com/connections.", "error");
  } catch (err) {
    setFailure(err, explainGoogleError);
  }
}

/** What the server says when it sends the visitor back. Keep in step with server/google-sign-in.ts. */
const OUTCOME: Record<string, [message: string, kind: "ok" | "error"]> = {
  connected: ["Connected to Google Search Console. Choose a site to see its searches.", "ok"],
  declined: ["Search Console access wasn't granted, so nothing was connected. To try again, connect and leave its box ticked.", "error"],
  expired: ["That sign-in took too long or was already used. Connect again.", "error"],
  "not-allowed": ["That Google account isn't on this site's list of people who can connect.", "error"],
  failed: ["Google couldn't complete the sign-in. Try again in a moment.", "error"],
};

/** If the visitor has just come back from Google, opens My site and says how it went. */
export function returnFromGoogle(): void {
  const address = new URL(location.href);
  const outcome = address.searchParams.get("google");
  if (outcome === null) return;
  address.searchParams.delete("google");
  history.replaceState(null, "", address);
  if (!Object.hasOwn(OUTCOME, outcome)) return;
  setSiteSource("google");
  setTab("mysite");
  setStatus(...OUTCOME[outcome]);
}

export function initConnection(): void {
  $<HTMLAnchorElement>("googleConnect").href = CONNECT_URL;
  const button = $<HTMLButtonElement>("googleDisconnect");
  button.addEventListener("click", () => void disconnect());
  busyChanged.on((busy) => (button.disabled = busy)); // A report on its way would bring the figures back.
}
