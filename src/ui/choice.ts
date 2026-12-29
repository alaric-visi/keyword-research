// Groups of buttons where one is chosen: tabs, radio buttons and filters.

import { button } from "./dom";

/** Marks the chosen button. Only it can be reached with Tab; the arrow keys move between the rest. */
export function markChosen(buttons: Iterable<HTMLButtonElement>, isChosen: (btn: HTMLButtonElement) => boolean, state: "ariaSelected" | "ariaChecked"): void {
  for (const btn of buttons) {
    const chosen = isChosen(btn);
    btn.classList.toggle("on", chosen);
    btn[state] = String(chosen);
    btn.tabIndex = chosen ? 0 : -1;
  }
}

/** One of a row of small buttons, such as a filter or a matching article. */
export const chip = (textContent: string, on: boolean, onClick: () => void, more: { title?: string; disabled?: boolean } = {}) =>
  button({ className: `chip${on ? " on" : ""}`, textContent, ariaPressed: String(on), ...more }, onClick);

/** Arrow keys, Home and End move to a button and choose it, as visitors expect of tabs and radio buttons. */
export function chooseWithArrows(group: Iterable<HTMLButtonElement>): void {
  const buttons = [...group];
  const last = buttons.length - 1;
  buttons.forEach((btn, i) =>
    btn.addEventListener("keydown", (e) => {
      const to = { ArrowRight: i === last ? 0 : i + 1, ArrowDown: i === last ? 0 : i + 1, ArrowLeft: i ? i - 1 : last, ArrowUp: i ? i - 1 : last, Home: 0, End: last }[e.key];
      if (to === undefined) return;
      e.preventDefault();
      buttons[to].focus();
      buttons[to].click();
    }),
  );
}
