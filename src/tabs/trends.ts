// Trends tab: interest over time from Wikipedia monthly pageviews.

import { getMonthlyViews, searchArticles, wikiLang, type MonthViews, type WikiArticle } from "../sources/wikipedia";
import { $, downloadCsv, fmtCompact, fmtInt, fmtMonth, fmtPct, h, svg, type TabContext } from "../ui";

const MONTH_LETTERS = ["J", "F", "M", "A", "M", "J", "J", "A", "S", "O", "N", "D"];
const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const monthDate = (m: string) => new Date(`${m}-01T00:00:00Z`);

export function createTrendsTab(ctx: TabContext) {
  const results = $("trendsResults");
  const empty = $("trendsEmpty");
  const chips = $("trendArticles");
  let articles: WikiArticle[] = [];
  let current: { title: string; lang: string; data: MonthViews[] } | null = null;

  function renderStats(data: MonthViews[]): void {
    const el = $("trendStats");
    const last12 = data.slice(-12);
    const prev12 = data.slice(-24, -12);
    const sum = (xs: MonthViews[]) => xs.reduce((s, x) => s + x.views, 0);
    const peak = data.reduce((p, x) => (x.views > p.views ? x : p), data[0]);
    const latest = data[data.length - 1];
    const change = prev12.length === 12 && sum(prev12) > 0 ? sum(last12) / sum(prev12) - 1 : null;

    const stat = (label: string, value: string, cls = "") =>
      h("div", {}, h("dt", { textContent: label }), h("dd", { className: cls, textContent: value }));
    el.replaceChildren(
      stat("Avg monthly views (12 mo)", fmtInt.format(Math.round(sum(last12) / last12.length))),
      stat("Last 12 vs previous 12", change === null ? "—" : fmtPct(change), change === null ? "" : change >= 0 ? "low" : "high"),
      stat("Peak month", `${fmtMonth.format(monthDate(peak.month))} · ${fmtCompact.format(peak.views)}`),
      stat("Latest month", `${fmtMonth.format(monthDate(latest.month))} · ${fmtCompact.format(latest.views)}`),
    );
  }

  function renderLineChart(data: MonthViews[]): void {
    const box = $("trendChart");
    // Draw at the container's real width so tick labels stay readable on phones.
    const W = Math.round(Math.max(300, Math.min(960, box.clientWidth || 720)));
    const H = W < 520 ? 200 : 240;
    const pad = { l: 48, r: 12, t: 12, b: 28 };
    const iw = W - pad.l - pad.r;
    const ih = H - pad.t - pad.b;
    const max = Math.max(...data.map((d) => d.views), 1);
    const niceMax = (() => {
      const p = 10 ** Math.floor(Math.log10(max));
      return Math.ceil(max / p) * p;
    })();
    const x = (i: number) => pad.l + (data.length === 1 ? iw / 2 : (i / (data.length - 1)) * iw);
    const y = (v: number) => pad.t + ih - (v / niceMax) * ih;

    const chart = svg("svg", { viewBox: `0 0 ${W} ${H}`, class: "line-chart", role: "img", "aria-label": "Monthly Wikipedia views" });

    for (let g = 0; g <= 4; g++) {
      const v = (niceMax / 4) * g;
      chart.append(
        svg("line", { x1: pad.l, x2: W - pad.r, y1: y(v), y2: y(v), class: g ? "grid" : "axis" }),
        svg("text", { x: pad.l - 8, y: y(v) + 4, class: "tick", "text-anchor": "end" }, fmtCompact.format(v)),
      );
    }
    const firstJan = data.findIndex((d) => d.month.endsWith("-01"));
    data.forEach((d, i) => {
      // Label each January, plus the first month when the first January is far enough away not to collide.
      if (d.month.endsWith("-01") || (i === 0 && (firstJan === -1 || firstJan > 3))) {
        chart.append(svg("text", { x: x(i), y: H - 8, class: "tick", "text-anchor": i === 0 ? "start" : "middle" }, d.month.slice(0, 4)));
      }
    });

    const pts = data.map((d, i) => `${x(i).toFixed(1)},${y(d.views).toFixed(1)}`).join(" ");
    chart.append(
      svg("polygon", { points: `${x(0)},${y(0)} ${pts} ${x(data.length - 1)},${y(0)}`, class: "area" }),
      svg("polyline", { points: pts, class: "line" }),
    );

    const guide = svg("line", { y1: pad.t, y2: pad.t + ih, class: "guide", visibility: "hidden" });
    const dot = svg("circle", { r: 4, class: "dot", visibility: "hidden" });
    chart.append(guide, dot);

    const tip = h("div", { className: "chart-tip", hidden: true });
    const hit = svg("rect", { x: pad.l, y: pad.t, width: iw, height: ih, class: "hit" });
    chart.append(hit);

    const show = (clientX: number) => {
      const r = chart.getBoundingClientRect();
      const sx = ((clientX - r.left) / r.width) * W;
      const i = Math.max(0, Math.min(data.length - 1, Math.round(((sx - pad.l) / iw) * (data.length - 1))));
      const d = data[i];
      for (const el of [guide, dot]) el.setAttribute("visibility", "visible");
      guide.setAttribute("x1", String(x(i)));
      guide.setAttribute("x2", String(x(i)));
      dot.setAttribute("cx", String(x(i)));
      dot.setAttribute("cy", String(y(d.views)));
      tip.hidden = false;
      tip.replaceChildren(h("strong", { textContent: fmtInt.format(d.views) }), ` views · ${fmtMonth.format(monthDate(d.month))}`);
      const px = (x(i) / W) * r.width;
      tip.style.left = `${Math.min(Math.max(px, 70), r.width - 70)}px`;
      tip.style.top = `${(y(d.views) / H) * r.height}px`;
    };
    const hide = () => {
      for (const el of [guide, dot]) el.setAttribute("visibility", "hidden");
      tip.hidden = true;
    };
    hit.addEventListener("pointermove", (e) => show(e.clientX));
    hit.addEventListener("pointerdown", (e) => show(e.clientX));
    hit.addEventListener("pointerleave", hide);

    box.replaceChildren(chart, tip);
  }

  function renderSeason(data: MonthViews[]): void {
    const box = $("trendSeason");
    const totals = new Array(12).fill(0);
    const counts = new Array(12).fill(0);
    for (const d of data) {
      const m = Number(d.month.slice(5, 7)) - 1;
      totals[m] += d.views;
      counts[m]++;
    }
    const avgs = totals.map((t, i) => (counts[i] ? t / counts[i] : 0));
    const max = Math.max(...avgs, 1);
    const min = Math.min(...avgs.filter(Boolean), max);
    const overall = avgs.reduce((a, b) => a + b, 0) / avgs.filter(Boolean).length || 1;
    box.replaceChildren(
      ...avgs.map((a, i) => {
        const fill = h("span", { className: "fill" });
        // Scale from the quietest month to the busiest so seasonal swings are visible.
        const rel = max > min ? (a - min) / (max - min) : 1;
        fill.style.height = `${a ? 12 + rel * 88 : 0}%`;
        return h(
          "div",
          {
            className: `season-bar${a >= overall * 1.1 ? " hot" : a <= overall * 0.9 ? " cold" : ""}`,
            title: `${MONTH_NAMES[i]}: ${fmtInt.format(Math.round(a))} average views (${fmtPct(a / overall - 1)} vs average)`,
          },
          fill,
          h("span", { className: "lbl", textContent: MONTH_LETTERS[i] }),
        );
      }),
    );
  }

  function renderChips(): void {
    chips.replaceChildren(
      ...articles.map((a) =>
        h("button", {
          type: "button",
          className: `chip${a.title === current?.title ? " on" : ""}`,
          textContent: a.title,
          title: a.snippet,
          dataset: { title: a.title },
        }),
      ),
    );
  }

  async function loadArticle(title: string, lang: string): Promise<void> {
    ctx.setBusy(true);
    ctx.setStatus(`Loading views for “${title}”…`);
    try {
      const data = await getMonthlyViews(title, lang);
      current = { title, lang, data };
      renderChips();
      $("trendTitle").textContent = title;
      $<HTMLAnchorElement>("trendLink").href = `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(title.replace(/ /g, "_"))}`;
      results.hidden = false;
      empty.hidden = true;
      if (!data.length) {
        $("trendStats").replaceChildren();
        $("trendChart").replaceChildren(h("p", { className: "muted center pad", textContent: "No recorded views for this article in the last 3 years." }));
        $("trendSeason").replaceChildren();
        ctx.setStatus("");
        return;
      }
      renderStats(data);
      renderLineChart(data);
      renderSeason(data);
      ctx.setStatus("");
    } catch (err) {
      ctx.setStatus((err as Error).message, "error");
    } finally {
      ctx.setBusy(false);
    }
  }

  // Redraw at the new width when the window is resized.
  let resizeTimer = 0;
  window.addEventListener("resize", () => {
    clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(() => {
      if (current?.data.length && !results.hidden) renderLineChart(current.data);
    }, 150);
  });

  chips.addEventListener("click", (e) => {
    const title = (e.target as HTMLElement).closest("button")?.dataset.title;
    if (title && current && !ctx.isBusy()) void loadArticle(title, current.lang);
  });

  $("trendExport").addEventListener("click", () => {
    if (!current) return;
    downloadCsv(
      "wikipedia-views",
      ["article", "wiki", "month", "views"],
      current.data.map((d) => [current!.title, `${current!.lang}.wikipedia`, d.month, d.views]),
    );
  });

  async function run(seeds: string[], country: string): Promise<void> {
    const q = seeds[0];
    const lang = wikiLang(country);
    ctx.setBusy(true);
    ctx.setStatus(`Searching ${lang}.wikipedia.org for “${q}”…`);
    try {
      articles = await searchArticles(q, lang);
    } catch (err) {
      ctx.setStatus((err as Error).message, "error");
      return;
    } finally {
      ctx.setBusy(false);
    }
    if (!articles.length) {
      results.hidden = true;
      empty.hidden = false;
      ctx.setStatus(`No ${lang}.wikipedia.org article matches “${q}”. Try a broader topic.`, "error");
      return;
    }
    current = null;
    await loadArticle(articles[0].title, lang);
  }

  return { run };
}
