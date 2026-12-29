// Switching between the tabs.

import { setTab, tabChanged, view, type Tab } from "../store/view";
import { chooseWithArrows, markChosen } from "../ui/choice";
import { setStatus } from "../ui/status";

const buttons = document.querySelectorAll<HTMLButtonElement>("#tabs button");

function render(): void {
  markChosen(buttons, (btn) => btn.dataset.tab === view.tab, "ariaSelected");
  // Results and options that belong to one tab carry its name.
  document.querySelectorAll<HTMLElement>("[data-panel]").forEach((el) => (el.hidden = el.dataset.panel !== view.tab));
  setStatus("");
}

export function initTabs(): void {
  for (const btn of buttons) btn.addEventListener("click", () => setTab(btn.dataset.tab as Tab));
  chooseWithArrows(buttons);
  tabChanged.on(render);
  render();
}
