// The large title at the top of a tab's results, with its main figures beside it.

import { $, h } from "./dom";

export interface Figure {
  label: string;
  value: string;
  cls?: string;
}

const LONG = 22;

/** Fills the headline in section `id`. The first figure is shown largest. */
export function showHeadline(id: string, title: string, figures: Figure[]): void {
  const heading = $(id).querySelector("h2")!;
  heading.textContent = title;
  heading.classList.toggle("long", title.length > LONG);
  $(id)
    .querySelector("dl")!
    .replaceChildren(...figures.map(({ label, value, cls = "" }) => h("div", {}, h("dt", { textContent: label }), h("dd", { className: cls, textContent: value }))));
}
