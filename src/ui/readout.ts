// The guide line, dots and tooltip that follow the pointer along a chart.

import type { Point } from "../core/curve";
import { h, svg } from "./dom";

interface Readout {
  /** Where the guide line starts and ends, in the chart's own units. */
  top: number;
  bottom: number;
  points: Point[];
  /** Several lines get a dot each, in their own colour. Without this, one dot follows `points`. */
  lines?: { points: (Point | null)[]; className: string }[];
  text: (index: number) => (Node | string)[];
}

/** `box` must be positioned, because the tooltip is placed inside it. */
export function addReadout(box: HTMLElement, chart: SVGSVGElement, { top, bottom, points, lines = [{ points, className: "" }], text }: Readout): void {
  const { width, height } = chart.viewBox.baseVal;
  const [first, last] = [points[0].x, points[points.length - 1].x];
  const guide = svg("line", { y1: top, y2: bottom, class: "guide", visibility: "hidden" });
  const dots = lines.map(({ className }) => svg("circle", { r: 4, class: `dot ${className}`, visibility: "hidden" }));
  const hit = svg("rect", { x: first, y: top, width: Math.max(1, last - first), height: bottom - top, class: "hit" });
  const tip = h("div", { className: "chart-tip", hidden: true });
  chart.append(guide, ...dots, hit);
  box.append(tip);

  const show = ({ clientX }: PointerEvent) => {
    const frame = chart.getBoundingClientRect();
    const across = (((clientX - frame.left) / frame.width) * width - first) / (last - first || 1);
    const i = Math.max(0, Math.min(points.length - 1, Math.round(across * (points.length - 1))));
    const { x, y } = points[i];
    guide.setAttribute("visibility", "visible");
    guide.setAttribute("x1", String(x));
    guide.setAttribute("x2", String(x));
    dots.forEach((dot, n) => {
      const at = lines[n].points[i];
      dot.setAttribute("visibility", at ? "visible" : "hidden");
      if (!at) return;
      dot.setAttribute("cx", String(at.x));
      dot.setAttribute("cy", String(at.y));
    });
    tip.hidden = false;
    tip.replaceChildren(...text(i));
    tip.style.left = `${Math.min(Math.max((x / width) * frame.width, 80), frame.width - 80)}px`;
    tip.style.top = `${(y / height) * frame.height}px`;
  };
  hit.addEventListener("pointermove", show);
  hit.addEventListener("pointerdown", show);
  hit.addEventListener("pointerleave", () => {
    for (const el of [guide, ...dots]) el.setAttribute("visibility", "hidden");
    tip.hidden = true;
  });
}
