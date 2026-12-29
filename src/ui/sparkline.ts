import type { BingWeek } from "../sources/bing";
import { svg } from "./dom";
import { fmtDate, fmtInt } from "./format";
import { muted } from "./table";

/** Weekly impressions, small enough for a table cell. */
export function sparkline(weeks: BingWeek[]): Element {
  if (weeks.length < 2) return muted("—");
  const [W, H] = [120, 28];
  const values = weeks.map((w) => w.impressions);
  const max = Math.max(...values, 1);
  const points = values.map((v, i) => `${((i / (values.length - 1)) * W).toFixed(1)},${(H - 2 - (v / max) * (H - 4)).toFixed(1)}`);
  const [from, to] = [weeks[0], weeks[weeks.length - 1]].map((w) => fmtDate.format(new Date(w.date)));
  return svg(
    "svg",
    { viewBox: `0 0 ${W} ${H}`, class: "spark", role: "img", "aria-label": `${weeks.length} weeks from ${from} to ${to}` },
    svg("title", {}, `${from} – ${to} · peak ${fmtInt.format(max)}/week`),
    svg("polyline", { points: points.join(" ") }),
  );
}
