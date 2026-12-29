// The About box, which also opens from links ending in #about-keyword-research.

import { $, closeOnBackdrop } from "./dom";

const HASH = "#about-keyword-research";

export function initAbout(): void {
  const about = $<HTMLDialogElement>("about-dialog");
  $("btn-about").addEventListener("click", () => about.showModal());
  $("btn-close-about").addEventListener("click", () => about.close());
  closeOnBackdrop(about);
  about.addEventListener("close", () => {
    if (location.hash === HASH) history.replaceState(null, "", location.pathname + location.search);
  });
  if (location.hash === HASH) about.showModal();
}
