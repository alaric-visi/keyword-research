// What My site shows below its form. Bing and Google each keep their last report,
// so changing between them doesn't mean loading it again.

import type { FiguresWithCtr } from "../../core/site-period";
import type { SiteSource } from "../../store/view";
import { createStrip } from "../../ui/demand-strip";
import type { Strip } from "../../ui/demand-strip";
import { $ } from "../../ui/dom";
import { fmtInt } from "../../ui/format";
import { showHeadline } from "../../ui/headline";
import { percent, shortAddress, showPosition } from "./figures";
import { showCompeting, showPages, type CompetingReport, type PagesReport } from "./pages";
import { showSearches, type SearchesReport } from "./searches";

export interface Overview {
  site: string;
  /** The site, or the one page the report is about. */
  subject: string;
  totals: FiguresWithCtr;
  strip: Strip;
  stripAbout: string;
  /** Anything the figures leave out. */
  note: string;
}

export type SiteReport = Overview & (SearchesReport | PagesReport | CompetingReport) & { loadMore?: () => void };

const ENGINE: Record<SiteSource, string> = { bing: "Bing", google: "Google" };
const SECTION: Record<SiteReport["kind"], string> = { searches: "siteResults", pages: "sitePages", competing: "siteCompeting" };

const strip = createStrip("siteStrip");
const reports: Partial<Record<SiteSource, SiteReport>> = {};
let shown: SiteSource = "bing";

function render(isMore = false): void {
  const report = reports[shown];
  const engine = ENGINE[shown];
  $("siteOverview").hidden = !report;
  $("siteEmpty").hidden = !!report;
  $("siteMore").hidden = !report?.loadMore;
  for (const [kind, id] of Object.entries(SECTION)) $(id).hidden = kind !== report?.kind;
  if (!report) return;

  const { impressions, clicks, ctr, position } = report.totals;
  showHeadline("siteHeadline", shortAddress(report.subject), [
    { label: `${engine} impressions`, value: fmtInt.format(impressions) },
    { label: "Clicks", value: fmtInt.format(clicks) },
    { label: "CTR", value: percent(ctr) },
    { label: "Average position", value: showPosition(position) },
  ]);
  strip.show(report.strip, report.stripAbout);
  $("siteNote").textContent = report.note;
  if (report.kind === "searches") showSearches(report, { ...report, engine }, isMore);
  else if (report.kind === "pages") showPages(report, report.site);
  else showCompeting(report, report.site);
}

/** Changes between Bing's report and Google's. */
export function showReportsFrom(source: SiteSource): void {
  if (source === shown) return;
  shown = source;
  render();
}

/** Keeps a new report and shows it, or clears the last one. */
export function setReport(source: SiteSource, report: SiteReport | null, isMore = false): void {
  if (report) reports[source] = report;
  else delete reports[source];
  if (source === shown) render(isMore);
}

export const initResults = () => $("siteMoreButton").addEventListener("click", () => reports[shown]?.loadMore?.());
