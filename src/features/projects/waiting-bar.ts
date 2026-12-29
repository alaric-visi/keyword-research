// Says how many keywords have no figures yet, and looks up as many as the allowance covers.

import { plural } from "../../core/keywords";
import { allowanceChanged, currentAllowance, describeAllowance } from "../../store/allowance";
import { button, h } from "../../ui/dom";
import { fmtInt } from "../../ui/format";
import { busyChanged, isBusy } from "../../ui/status";
import { lookUpWaiting, waitingKeywords } from "../volumes/seodata-lookups";
import { listsChanged } from "./lists";

/** Fills every element marked data-waiting. */
export function initWaitingBars(): void {
  for (const bar of document.querySelectorAll<HTMLElement>("[data-waiting]")) {
    const message = h("p");
    const lookUp = button({ className: "btn primary" }, () => void lookUpWaiting());
    bar.append(message, lookUp);

    const render = () => {
      const { waiting, next } = waitingKeywords();
      const allowance = currentAllowance();
      bar.hidden = !waiting.length;
      message.textContent = `${plural(waiting.length, "keyword has", "keywords have", fmtInt.format(waiting.length))} no figures yet. ${allowance ? describeAllowance(allowance) : ""}${next ? "" : " Your list is saved, so you can carry on when there are more."}`;
      lookUp.textContent = next ? `Look up ${next === waiting.length ? "" : "next "}${next}` : "Look up";
      lookUp.disabled = !next || isBusy();
    };
    for (const event of [listsChanged, allowanceChanged]) event.on(render);
    busyChanged.on(render);
    render();
  }
}
