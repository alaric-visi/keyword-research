// My site's Bing side: the searches a site appears for, from Bing Webmaster Tools.

import { plural } from "../../core/keywords";
import { datesCompared, siteQueries } from "../../core/site-opportunities";
import { impressionsByDate, siteFigures } from "../../core/site-queries";
import { explainBingError, getQueryStats, getUserSites } from "../../sources/bing";
import { $, option } from "../../ui/dom";
import { fmtDate } from "../../ui/format";
import { revealResults } from "../../ui/layout";
import { busyChanged, setFailure, setStatus, whileBusy } from "../../ui/status";
import { currentProject } from "../../store/projects";
import { keepSiteSearches } from "../../store/site-searches";
import { requireBingKey } from "../keys/panel";
import { shortAddress } from "./figures";
import { setReport } from "./results";

const siteSelect = $<HTMLSelectElement>("siteSelect");
const loadButton = $<HTMLButtonElement>("siteLoad");
const searchesButton = $<HTMLButtonElement>("siteQueries");

const DAY = 86_400_000;

async function loadSites(): Promise<void> {
  const key = requireBingKey();
  if (!key) return;
  setStatus("Loading your Bing Webmaster Tools sites…");
  try {
    await whileBusy(async (signal) => {
      const sites = await getUserSites(key, signal);
      const options = sites.map((s) => option(s.url, s.verified ? s.url : `${s.url} (not verified)`));
      siteSelect.replaceChildren(...(sites.length ? options : [option("", "No sites in this account")]));
      siteSelect.disabled = !sites.length;
      // The white button is always the next step.
      loadButton.className = sites.length ? "btn" : "btn-primary-action";
      searchesButton.className = sites.length ? "btn-primary-action" : "btn";
      if (sites.length) setStatus(`Found ${plural(sites.length, "site")}.`, "ok");
      else setStatus("This Bing account has no sites yet.", "error");
    });
  } catch (err) {
    setFailure(err, explainBingError);
  }
}

async function loadSearches(): Promise<void> {
  const key = requireBingKey();
  const site = siteSelect.value;
  if (!key || !site) return;
  const page = $<HTMLInputElement>("sitePage").value.trim();
  const project = currentProject().id;
  revealResults();
  setStatus(`Loading Bing searches for ${page || site}…`);
  try {
    const raw = await whileBusy((signal) => getQueryStats(site, key, page || undefined, signal));
    if (!raw.length) {
      setReport("bing", null);
      return setStatus("Bing has no search data for this site yet.", "error");
    }
    const searches = siteQueries(raw);
    const compared = datesCompared(raw);
    const dates = impressionsByDate(raw);
    const [first, second] = dates.map((d) => Date.parse(d.date));
    const totals = siteFigures(searches);
    const comparison = !compared ? null : compared === 1 ? { latest: "the latest date", earlier: "the one before" } : { latest: `the latest ${compared} dates`, earlier: `the ${compared} before` };
    const [from, to] = [dates[0], dates[dates.length - 1]].map((d) => d && fmtDate.format(new Date(d.date)));
    if (!page) keepSiteSearches(project, { engine: "Bing", site: shortAddress(site), dates: from ? `${from} to ${to}` : "all dates", totals, searches, comparison });
    setReport("bing", {
      kind: "searches",
      site,
      subject: page || site,
      totals,
      strip: {
        points: dates.map((d) => ({ label: fmtDate.format(new Date(d.date)), value: d.impressions })),
        unit: "impressions",
        period: second - first >= 6 * DAY ? "week" : "day",
      },
      stripAbout: "Bing impressions for all the searches below, added together.",
      note: "",
      searches,
      comparison,
    });
    setStatus(`${plural(searches.length, "search", "searches")} found.`, "ok");
  } catch (err) {
    setFailure(err, explainBingError);
  }
}

export function initBingSite(): void {
  loadButton.addEventListener("click", () => void loadSites());
  searchesButton.addEventListener("click", () => void loadSearches());
  busyChanged.on((busy) => {
    loadButton.disabled = busy;
    searchesButton.disabled = busy || !siteSelect.value;
  });
}
