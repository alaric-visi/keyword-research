// The drawer where visitors enter, save and remove their API keys.

import { allowanceChanged, refreshAllowance } from "../../store/allowance";
import { bingKey, dataForSeoLogin, seodataKey, type ApiKey } from "../../store/keys";
import { $ } from "../../ui/dom";
import { setupDrawer } from "../../ui/drawer";
import { setStatus } from "../../ui/status";
import { onBing } from "./status";

const TAB_ONLY = "Saved for this tab only. Tick “Remember” to keep it after you close the tab.";

const panel = setupDrawer("keyPanel");

const inputId = (bing: boolean) => (bing ? "bingKeyInput" : "keyInput");

function openAt(id: string): void {
  if (!panel.open) panel.showModal();
  $(id).focus();
}

/** A saved key. Without one, opens the drawer, explains why and returns null. */
function requireKey({ value }: ApiKey, input: string, name: string): string | null {
  if (!value) {
    openAt(input);
    setStatus(`Add your ${name} first, under API keys.`, "error");
  }
  return value;
}
export const requireBingKey = () => requireKey(bingKey, inputId(true), "Bing Webmaster Tools API key");
/** "login:password" */
export const requireDataForSeoLogin = () => requireKey(dataForSeoLogin, "dataForSeoName", "DataForSEO API login");

interface Hint {
  text: string;
  warn?: boolean;
}

/** Wires up one key card: input, show/hide, remember, save and remove. `name` is for a key that is a login name and a password. */
function setupCard(prefix: "key" | "bingKey" | "dataForSeo", key: ApiKey, label: string, hint: () => Hint, name?: HTMLInputElement): (hint: Hint) => void {
  const input = $<HTMLInputElement>(`${prefix}Input`);
  const remember = $<HTMLInputElement>(`${prefix}Remember`);

  const showHint = ({ text, warn }: Hint) => {
    $(`${prefix}Hint`).className = warn ? "hint warn" : "hint";
    $(`${prefix}Hint`).textContent = text;
  };
  const render = () => {
    const [, before = "", after = ""] = (name && /^(.*?):(.*)$/.exec(key.value ?? "")) ?? [];
    if (name) name.value = before;
    input.value = name ? after : (key.value ?? "");
    remember.checked = key.remembered;
    showHint(hint());
  };
  const save = (value: string) => {
    key.save(value, remember.checked);
    setStatus(value ? `${label} saved.` : `${label} removed.`, "ok");
  };

  $(`${prefix}Toggle`).addEventListener("click", (e) => {
    const show = input.type === "password";
    input.type = show ? "text" : "password";
    const btn = e.currentTarget as HTMLButtonElement;
    btn.textContent = show ? "Hide" : "Show";
    btn.ariaLabel = show ? "Hide key" : "Show key";
  });
  $(`${prefix}Form`).addEventListener("submit", (e) => {
    e.preventDefault();
    save(name ? `${name.value.trim()}:${input.value.trim()}` : input.value.trim());
  });
  $(`${prefix}Clear`).addEventListener("click", () => save(""));
  key.changed.on(render);
  render();
  return showHint;
}

export function initKeyPanel(): void {
  $("keyPill").addEventListener("click", () => openAt(inputId(onBing())));

  const showSeodataHint = setupCard("key", seodataKey, "seodata.dev key", () => {
    if (!seodataKey.value) return { text: "No key saved. You're using the anonymous allowance of 20 lookups a day." };
    if (!seodataKey.value.startsWith("sd_")) return { warn: true, text: "This doesn't look like a seodata.dev key (they start with sd_live_)." };
    return { text: seodataKey.remembered ? "Saved on this device. Lookups use your key's allowance." : TAB_ONLY };
  });
  setupCard("bingKey", bingKey, "Bing key", () => ({
    text: !bingKey.value ? "No key saved. Bing lookups require a Bing Webmaster Tools API key." : bingKey.remembered ? "Saved on this device." : TAB_ONLY,
  }));

  const loginName = $<HTMLInputElement>("dataForSeoName");
  setupCard("dataForSeo", dataForSeoLogin, "DataForSEO login", () => ({ text: !dataForSeoLogin.value ? "No login saved." : dataForSeoLogin.remembered ? "Saved on this device." : TAB_ONLY }), loginName);

  seodataKey.changed.on(() => void refreshAllowance());
  allowanceChanged.on(({ keyRejected }) => {
    if (keyRejected) showSeodataHint({ warn: true, text: "seodata.dev doesn't recognise this key. Check it for missing characters." });
  });
}
