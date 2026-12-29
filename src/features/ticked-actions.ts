// The "Get volumes" and "Add to project" buttons on tables with tick boxes.

import { $ } from "../ui/dom";
import { busyChanged, isBusy } from "../ui/status";
import { addFromTab } from "./projects/add";
import { lookUpFromAnotherTab } from "./volumes";

const MAX = 25;

/** Returns a function to call when the ticked keywords change. */
export function setupTickedActions(options: { volumes: string; add: string; noun: string; ticked: () => string[]; country: () => string }): () => void {
  const button = $<HTMLButtonElement>(options.volumes);
  const add = $<HTMLButtonElement>(options.add);
  const update = () => {
    const count = options.ticked().length;
    button.disabled = add.disabled = count === 0 || isBusy();
    add.textContent = count ? `Add to project (${count})` : "Add to project";
    button.textContent = count ? `Get volumes (${Math.min(count, MAX)})` : "Get volumes";
    button.title = count > MAX ? `Only the first ${MAX} ticked ${options.noun} will be looked up` : "Look up on seodata.dev, one lookup each";
  };
  button.addEventListener("click", () => {
    const keywords = options.ticked().slice(0, MAX);
    if (keywords.length) lookUpFromAnotherTab(keywords, options.country());
  });
  add.addEventListener("click", () => addFromTab(options.ticked(), options.country()));
  busyChanged.on(update);
  return update;
}
