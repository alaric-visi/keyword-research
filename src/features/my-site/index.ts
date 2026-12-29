// My site tab: how a visitor's own site does in Google and Bing.

import { setSiteSource, siteSourceChanged, tabChanged, view, type SiteSource } from "../../store/view";
import { chooseWithArrows, markChosen } from "../../ui/choice";
import { $ } from "../../ui/dom";
import { setStatus } from "../../ui/status";
import { initBingSite } from "./bing";
import { initGoogleSite, showSearchesFor } from "./google";
import { checkConnection, connectionChanged, google, initConnection } from "./google-connection";
import { initPages } from "./pages";
import { initResults, showReportsFrom } from "./results";
import { initSearches } from "./searches";

const sourceButtons = document.querySelectorAll<HTMLButtonElement>("#siteSourceSeg button");

function render(): void {
  const wantsGoogle = view.siteSource === "google";
  const source: SiteSource = wantsGoogle && google?.available !== false ? "google" : "bing";
  markChosen(sourceButtons, (btn) => btn.dataset.siteSource === source, "ariaChecked");
  $("siteSourceRow").hidden = !google?.available;
  $("bingSiteForm").hidden = source !== "bing";
  $("googleForm").hidden = source !== "google" || !google?.email;
  $("googleOffer").hidden = source !== "google" || !google || !!google.email;
  $("siteEmptyBing").hidden = source !== "bing";
  $("siteEmptyGoogle").hidden = source !== "google";
  showReportsFrom(source);
}

export function initMySite(): void {
  initResults();
  initSearches();
  initPages(showSearchesFor);
  initBingSite();
  initGoogleSite();
  initConnection();
  for (const btn of sourceButtons) {
    btn.addEventListener("click", () => {
      setStatus("");
      setSiteSource(btn.dataset.siteSource as SiteSource);
    });
  }
  chooseWithArrows(sourceButtons);
  siteSourceChanged.on(render);
  connectionChanged.on(render);
  const checkWhenOpen = () => {
    if (view.tab === "mysite") void checkConnection();
  };
  tabChanged.on(checkWhenOpen);
  checkWhenOpen();
  render();
}
