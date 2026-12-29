// Fitting the page to the screen: folding the search options away, and bringing results into view.

import { $ } from "./dom";

const NARROW = "(max-width: 760px)";

/** Brings the results up when something runs, if the visitor can't already see where they start. */
export function revealResults(): void {
  const { top } = $("status").getBoundingClientRect();
  if (window.matchMedia(NARROW).matches || top < 0) $("status").scrollIntoView({ block: "start" });
}

export function initLayout(): void {
  const options = $<HTMLDetailsElement>("options");
  const narrow = window.matchMedia(NARROW);
  const fit = () => (options.open = !narrow.matches);
  narrow.addEventListener("change", fit);
  fit();
}
