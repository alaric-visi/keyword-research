// My site tab: the Bing searches a visitor's own site appears for, from Bing
// Webmaster Tools GetQueryStats / GetPageQueryStats.

import { explainBingError, getQueryStats, getUserSites, type BingQueryRow } from "../bing";
import { $, downloadCsv, fmtDate, fmtInt, h, makeSortable, markSorted, type TabContext } from "../ui";
import { MAX_SEND } from "./ideas";

interface QueryAgg {
  query: string;
  impressions: number;
  clicks: number;
  ctr: number;
  /** Impression-weighted average position. */
  position: number;
}

type SortKey = "query" | "impressions" | "clicks" | "ctr" | "position";

/** Bing returns one row per query per period; fold them into one row per query. */
function aggregate(rows: BingQueryRow[]): QueryAgg[] {
  const map = new Map<string, { query: string; impressions: number; clicks: number; posWeighted: number }>();
  for (const r of rows) {
    const k = r.query.toLowerCase();
    const a = map.get(k) ?? { query: r.query, impressions: 0, clicks: 0, posWeighted: 0 };
    a.impressions += r.impressions;
    a.clicks += r.clicks;
    a.posWeighted += r.avgImpressionPosition * r.impressions;
    map.set(k, a);
  }
  return [...map.values()].map((a) => ({
    query: a.query,
    impressions: a.impressions,
    clicks: a.clicks,
    ctr: a.impressions ? a.clicks / a.impressions : 0,
    position: a.impressions ? a.posWeighted / a.impressions : 0,
  }));
}

export function createMySiteTab(ctx: TabContext, getCountry: () => string) {
  const siteSelect = $<HTMLSelectElement>("siteSelect");
  const loadBtn = $<HTMLButtonElement>("siteLoad");
  const queriesBtn = $<HTMLButtonElement>("siteQueries");
  const pageInput = $<HTMLInputElement>("sitePage");
  const results = $("siteResults");
  const empty = $("siteEmpty");
  const tbody = $("siteTbody");
  const filter = $<HTMLInputElement>("siteFilter");
  const all = $<HTMLInputElement>("siteAll");
  const sendBtn = $<HTMLButtonElement>("siteSend");
  const table = results.querySelector("table")!;

  let rows: QueryAgg[] = [];
  const selected = new Set<string>();
  let sort: { key: SortKey; dir: 1 | -1 } = { key: "impressions", dir: -1 };
  let label = "";

  function visible(): QueryAgg[] {
    const q = filter.value.trim().toLowerCase();
    const list = rows.filter((r) => !q || r.query.toLowerCase().includes(q));
    const { key, dir } = sort;
    list.sort((a, b) => (key === "query" ? a.query.localeCompare(b.query) : a[key] - b[key]) * dir || b.impressions - a.impressions);
    return list;
  }

  function updateSelection(list = visible()): void {
    const n = selected.size;
    sendBtn.disabled = n === 0 || ctx.isBusy();
    sendBtn.textContent = n ? `Get volumes (${Math.min(n, MAX_SEND)})` : "Get volumes";
    const ticked = list.filter((r) => selected.has(r.query.toLowerCase())).length;
    all.checked = list.length > 0 && ticked === list.length;
    all.indeterminate = ticked > 0 && ticked < list.length;
  }

  function render(): void {
    const list = visible();
    tbody.replaceChildren(
      ...list.map((r) => {
        const id = r.query.toLowerCase();
        return h(
          "tr",
          {},
          h("td", { className: "col-check" }, h("input", { type: "checkbox", checked: selected.has(id), ariaLabel: `Select ${r.query}`, dataset: { id } })),
          h("td", { className: "col-kw" }, h("span", { className: "kw", textContent: r.query })),
          h("td", { className: "num", textContent: fmtInt.format(r.impressions) }),
          h("td", { className: "num", textContent: fmtInt.format(r.clicks) }),
          h("td", { className: "num", textContent: `${(r.ctr * 100).toFixed(1)}%` }),
          h("td", { className: "num", textContent: r.position ? r.position.toFixed(1) : "—" }),
        );
      }),
    );
    if (!list.length) tbody.append(h("tr", {}, h("td", { colSpan: 6, className: "muted center pad", textContent: "No searches match this filter." })));
    $("siteCount").textContent = list.length === rows.length ? `${rows.length} searches` : `${list.length} of ${rows.length} searches`;
    markSorted(table, "ssort", sort.key, sort.dir);
    updateSelection(list);
  }

  tbody.addEventListener("change", (e) => {
    const box = e.target as HTMLInputElement;
    if (!box.dataset.id) return;
    if (box.checked) selected.add(box.dataset.id);
    else selected.delete(box.dataset.id);
    updateSelection();
  });

  all.addEventListener("change", () => {
    for (const r of visible()) {
      if (all.checked) selected.add(r.query.toLowerCase());
      else selected.delete(r.query.toLowerCase());
    }
    render();
  });

  filter.addEventListener("input", render);

  makeSortable(table, "ssort", (k) => {
    const key = k as SortKey;
    // Lower position is better, so it sorts ascending first.
    sort = sort.key === key ? { key, dir: sort.dir === 1 ? -1 : 1 } : { key, dir: key === "query" || key === "position" ? 1 : -1 };
    render();
  });

  sendBtn.addEventListener("click", () => {
    const keywords = rows.filter((r) => selected.has(r.query.toLowerCase())).map((r) => r.query).slice(0, MAX_SEND);
    if (keywords.length) ctx.sendToVolumes(keywords, getCountry());
  });

  $("siteExport").addEventListener("click", () =>
    downloadCsv(
      "bing-site-searches",
      ["site", "search", "impressions", "clicks", "ctr_pct", "avg_position"],
      visible().map((r) => [label, r.query, r.impressions, r.clicks, Number((r.ctr * 100).toFixed(2)), Number(r.position.toFixed(2))]),
    ),
  );

  loadBtn.addEventListener("click", async () => {
    if (!ctx.requireBingKey()) return;
    ctx.setBusy(true);
    ctx.setStatus("Loading your Bing Webmaster Tools sites…");
    try {
      const sites = await getUserSites(ctx.getBingKey()!);
      siteSelect.replaceChildren(
        ...(sites.length
          ? sites.map((s) => h("option", { value: s.url, textContent: s.verified ? s.url : `${s.url} (not verified)` }))
          : [h("option", { value: "", textContent: "No sites in this account" })]),
      );
      siteSelect.disabled = !sites.length;
      queriesBtn.disabled = !sites.length;
      ctx.setStatus(sites.length ? `Found ${sites.length} site${sites.length === 1 ? "" : "s"}.` : "This Bing account has no sites yet.", sites.length ? "ok" : "error");
    } catch (err) {
      ctx.setStatus(explainBingError(err), "error");
    } finally {
      ctx.setBusy(false);
    }
  });

  queriesBtn.addEventListener("click", async () => {
    if (!ctx.requireBingKey() || !siteSelect.value) return;
    const site = siteSelect.value;
    const page = pageInput.value.trim();
    ctx.setBusy(true);
    ctx.setStatus(`Loading Bing searches for ${page || site}…`);
    try {
      const raw = await getQueryStats(site, ctx.getBingKey()!, page || undefined);
      rows = aggregate(raw);
      selected.clear();
      label = page || site;
      const dates = raw.map((r) => r.date).filter(Boolean).sort();
      $("siteHint").textContent = dates.length
        ? `Bing data from ${fmtDate.format(new Date(dates[0]))} to ${fmtDate.format(new Date(dates[dates.length - 1]))}. Position is impression-weighted.`
        : "";
      results.hidden = false;
      empty.hidden = true;
      render();
      ctx.setStatus(rows.length ? `${rows.length} searches found.` : "Bing has no search data for this site yet.", rows.length ? "ok" : "error");
    } catch (err) {
      ctx.setStatus(explainBingError(err), "error");
    } finally {
      ctx.setBusy(false);
    }
  });

  return { refresh: () => updateSelection() };
}
