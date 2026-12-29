// My site's Google side: reports from Google Search Console.

import { competingPages } from "../../core/competing-pages";
import { plural } from "../../core/keywords";
import { compareTotals } from "../../core/site-opportunities";
import { datesToAsk, impressionsOverTime, pacificToday, periodFrom, within, type DateRange, type Figures } from "../../core/site-period";
import { siteFigures, type QueryTotals } from "../../core/site-queries";
import { sum } from "../../core/sum";
import { explainGoogleError, getDates, getGoogleSites, getPages, getSearches, getSearchesByPage, needsConnection, NOT_CONNECTED, type Report, type ReportRequest } from "../../sources/google";
import { currentProject } from "../../store/projects";
import { keepPositions } from "../../store/site-positions";
import { keepSiteSearches } from "../../store/site-searches";
import { $, option } from "../../ui/dom";
import { fmtDate, fmtInt } from "../../ui/format";
import { revealResults } from "../../ui/layout";
import { busyChanged, isBusy, setFailure, setStatus, whileBusy } from "../../ui/status";
import { shortAddress } from "./figures";
import type { Comparison } from "./filters";
import { connectionChanged, connectionLost, google } from "./google-connection";
import { setReport, type Overview } from "./results";

const siteSelect = $<HTMLSelectElement>("googleSite");
const reportSelect = $<HTMLSelectElement>("googleReport");
const periodSelect = $<HTMLSelectElement>("googlePeriod");
const pageInput = $<HTMLInputElement>("googlePage");
const showButton = $<HTMLButtonElement>("googleShow");

const fmtDay = (date: string) => fmtDate.format(new Date(date));
const describeDates = ({ from, to }: DateRange) => `${fmtDay(from)} to ${fmtDay(to)}`;

function fail(err: unknown): void {
  if (needsConnection(err)) connectionLost();
  setFailure(err, explainGoogleError);
}

/** The account whose sites are listed. */
let listedFor: string | null = null;
let listFailed = false;

function updateButton(): void {
  showButton.textContent = listFailed ? "Load my sites" : "Show report";
  showButton.disabled = isBusy() || !(siteSelect.value || listFailed);
}

const showOnly = (message: string) => siteSelect.replaceChildren(option("", message));

async function listSites(): Promise<void> {
  const email = google?.email ?? null;
  if (email === listedFor) return;
  listedFor = email;
  listFailed = false;
  siteSelect.disabled = true;
  updateButton();
  if (!email) return showOnly("Connect first");
  showOnly("Loading your sites…");
  try {
    const sites = await getGoogleSites();
    if (sites.length) siteSelect.replaceChildren(...sites.map((s) => option(s, s.startsWith("sc-domain:") ? `${shortAddress(s)} (whole domain)` : s)));
    else showOnly("No sites in this account");
    siteSelect.disabled = !sites.length;
    if (!sites.length) setStatus("This Google account has no sites in Search Console. Add one at search.google.com/search-console, then reload this page.", "error");
  } catch (err) {
    listedFor = null;
    listFailed = true;
    showOnly("Couldn't load your sites");
    fail(err);
  }
  updateButton();
}

/** What a report is about: a site, or one page of it. */
type Subject = Pick<ReportRequest, "site" | "page">;

/** Everything the reports share: Google's own totals, and what to compare. */
async function prepare(asked: Subject, days: number, signal: AbortSignal) {
  const today = pacificToday();
  const dates = (await getDates({ ...asked, ...datesToAsk(days, today) }, signal)).rows;
  const { now, before } = periodFrom(dates, days, today);
  const inPeriod = within(dates, now);
  const { points, period } = impressionsOverTime(inPeriod, now);
  const comparison: Comparison | null = before && { latest: `the ${days} days shown`, earlier: `the ${days} before` };
  const overview: Overview = {
    site: asked.site,
    subject: asked.page ?? asked.site,
    totals: siteFigures(inPeriod), // Google's own totals, which include the searches it keeps private.
    strip: { points: points.map((p) => ({ label: fmtDay(p.date), value: p.impressions })), unit: "impressions", period },
    stripAbout: `Google impressions, ${describeDates(now)}. Google's final figures arrive two or three days late.`,
    note: "",
  };
  return { now, before, overview, comparison };
}
type Prepared = Awaited<ReturnType<typeof prepare>>;

/** Says how much Google left out. It hides rare searches to protect the people who made them. */
function describeGaps(totals: Figures, rows: QueryTotals[], more: boolean): string {
  if (more) return `These are the ${fmtInt.format(rows.length)} searches with the most clicks. There are more.`;
  const by = totals.clicks ? "clicks" : "impressions";
  const share = sum(rows, (r) => r[by]) / totals[by];
  return share < 0.995 ? `Google keeps rare searches private. The ones below make up ${share < 0.01 ? "under 1" : Math.round(share * 100)}% of the ${by}.` : "";
}

const NOTHING: Report<never> = { rows: [], more: false };

/** One set of rows for the period and one for the period before, side by side. */
async function both<T>(get: (asked: ReportRequest, signal: AbortSignal) => Promise<Report<T>>, asked: Subject, { now, before }: Prepared, signal: AbortSignal) {
  return Promise.all([get({ ...asked, ...now }, signal), before ? get({ ...asked, ...before }, signal) : NOTHING]);
}

/** Rows loaded so far, so that "Load more" can add to them. */
interface Loaded {
  /** The project that was open at the start. */
  project: string;
  latest: Report<QueryTotals>;
  earlier: Report<QueryTotals>;
}

function presentSearches(asked: Subject, prepared: Prepared, loaded: Loaded, isMore = false): void {
  const { project, latest, earlier } = loaded;
  const { overview, comparison, now } = prepared;
  const searches = comparison ? compareTotals(latest, earlier, (q) => q.query) : latest.rows.map((q) => ({ ...q, change: null, recent: 0 }));
  if (!asked.page) {
    const [site, dates] = [shortAddress(asked.site), describeDates(now)];
    keepPositions(project, site, dates, latest.rows);
    keepSiteSearches(project, { engine: "Google", site, dates, totals: overview.totals, searches, comparison });
  }
  setReport(
    "google",
    {
      ...overview,
      kind: "searches",
      searches,
      comparison: comparison && { ...comparison, caveat: searches.some((s) => s.change === -1) ? CAVEAT : undefined },
      note: describeGaps(overview.totals, latest.rows, latest.more),
      loadMore: latest.more ? () => void loadMore(asked, prepared, loaded) : undefined,
    },
    isMore,
  );
  setStatus(`${plural(searches.length, "search", "searches", fmtInt.format(searches.length))} found.`, "ok");
}

/** Google leaves out both searches with no impressions and those with too few to show. */
const CAVEAT = "A search at -100% has gone from Google's list. It may still have a few impressions, because Google hides rare searches.";

const joined = <T>(a: Report<T>, b: Report<T>): Report<T> => ({ rows: [...a.rows, ...b.rows], more: b.more });

async function loadMore(asked: Subject, prepared: Prepared, { project, latest, earlier }: Loaded): Promise<void> {
  if (isBusy()) return;
  setStatus("Loading more searches…");
  try {
    await whileBusy(async (signal) => {
      const [next, nextEarlier] = await Promise.all([
        getSearches({ ...asked, ...prepared.now, start: latest.rows.length }, signal),
        earlier.more && prepared.before ? getSearches({ ...asked, ...prepared.before, start: earlier.rows.length }, signal) : NOTHING,
      ]);
      presentSearches(asked, prepared, { project, latest: joined(latest, next), earlier: joined(earlier, nextEarlier) }, true);
    });
  } catch (err) {
    fail(err);
  }
}

/** Clears the last report, and says why there isn't a new one. */
function showNothing(message: string): void {
  setReport("google", null);
  setStatus(message, "error");
}

async function reportSearches(asked: Subject, project: string, prepared: Prepared, signal: AbortSignal): Promise<void> {
  const [latest, earlier] = await both(getSearches, asked, prepared, signal);
  if (!latest.rows.length) return showNothing("Every search was too rare for Google to show. Try a longer period.");
  presentSearches(asked, prepared, { project, latest, earlier });
}

async function reportPages(asked: Subject, prepared: Prepared, signal: AbortSignal): Promise<void> {
  const { overview, comparison } = prepared;
  const [latest, earlier] = await both(getPages, asked, prepared, signal);
  const pages = comparison ? compareTotals(latest, earlier, (p) => p.page) : latest.rows.map((p) => ({ ...p, change: null, recent: 0 }));
  setReport("google", { ...overview, kind: "pages", pages, comparison, note: latest.more ? `These are the ${fmtInt.format(pages.length)} pages with the most clicks. There are more.` : "" });
  setStatus(`${plural(pages.length, "page", undefined, fmtInt.format(pages.length))} found.`, "ok");
}

async function reportCompeting(asked: Subject, { overview, now }: Prepared, signal: AbortSignal): Promise<void> {
  const { rows, more } = await getSearchesByPage({ ...asked, ...now }, signal);
  const searches = competingPages(rows);
  setReport("google", { ...overview, kind: "competing", searches, note: more ? "Your site has more searches than Google sends at once, so this covers the ones with the most clicks." : "" });
  setStatus(searches.length ? `${plural(searches.length, "search has", "searches have")} competing pages.` : "No competing pages found.", "ok");
}

async function showReport(): Promise<void> {
  const site = siteSelect.value;
  const kind = reportSelect.value;
  if (isBusy()) return;
  if (!site) return listSites();
  const project = currentProject().id;
  const page = (kind === "searches" && pageInput.value.trim()) || undefined;
  const asked = { site, page };
  revealResults();
  setStatus(`Loading Google figures for ${shortAddress(page ?? site)}…`);
  try {
    await whileBusy(async (signal) => {
      const prepared = await prepare(asked, Number(periodSelect.value), signal);
      if (!prepared.overview.totals.impressions) {
        showNothing(page ? "Google has no figures for that page in these dates. The address must be exactly as it appears in Google." : "Google has no figures for this site in these dates.");
      } else if (kind === "pages") await reportPages(asked, prepared, signal);
      else if (kind === "competing") await reportCompeting(asked, prepared, signal);
      else await reportSearches(asked, project, prepared, signal);
    });
  } catch (err) {
    fail(err);
  }
}

/** Shows the searches for one page, from the list of pages. */
export function showSearchesFor(site: string, page: string): void {
  if (!google?.email) return setStatus(NOT_CONNECTED, "error");
  siteSelect.value = site;
  reportSelect.value = "searches";
  pageInput.value = page;
  updateForm();
  void showReport();
}

const updateForm = () => ($("googlePageOption").hidden = reportSelect.value !== "searches");

export function initGoogleSite(): void {
  $("googleForm").addEventListener("submit", (e) => {
    e.preventDefault();
    void showReport();
  });
  reportSelect.addEventListener("change", updateForm);
  siteSelect.addEventListener("change", () => (pageInput.value = "")); // It belonged to the last site.
  busyChanged.on(updateButton);
  connectionChanged.on(() => void listSites());
}
