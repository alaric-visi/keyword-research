// Shows which API keys are saved: the button in the header and a badge on each card.

import { bingKey, dataForSeoLogin, seodataKey } from "../../store/keys";
import { showingBingVolumes, siteSourceChanged, sourceChanged, tabChanged, view } from "../../store/view";
import { $ } from "../../ui/dom";

const masked = (key: string) => (key.length <= 12 ? "••••" : `${key.slice(0, 6)}…${key.slice(-4)}`);

/** Whether the visitor is somewhere that uses Bing rather than seodata.dev. */
export const onBing = () => (view.tab === "mysite" && view.siteSource === "bing") || showingBingVolumes();

function renderBadge(id: string, key: string | null, missing: string): void {
  $(id).textContent = key ? `Saved (${masked(key)})` : missing;
  $(id).classList.toggle("ok", !!key);
}

function render(): void {
  const current = (onBing() ? bingKey : seodataKey).value;
  $("keyPill").classList.toggle("has-key", !!current);
  $("keyPill").classList.toggle("needs-key", !current && onBing());
  $("keyPillText").textContent = current ? `${onBing() ? "Bing" : "seodata"} ${masked(current)}` : onBing() ? "Bing key needed" : "none saved";
  renderBadge("seodataKeyBadge", seodataKey.value, "Optional");
  renderBadge("bingKeyBadge", bingKey.value, "Needed for Bing");
  renderBadge("dataForSeoBadge", dataForSeoLogin.value?.split(":")[0] ?? null, "Optional, paid");
}

export function initKeyStatus(): void {
  for (const event of [seodataKey.changed, bingKey.changed, dataForSeoLogin.changed, tabChanged, sourceChanged, siteSourceChanged]) event.on(render);
  render();
}
