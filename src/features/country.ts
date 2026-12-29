// The country choice shared by every tab.

import { COUNTRIES } from "../core/countries";
import { loadJSON, saveJSON } from "../store/storage";
import { $, option } from "../ui/dom";

const COUNTRY_KEY = "kx.country";
const select = $<HTMLSelectElement>("country");

export const getCountry = () => select.value;
export const setCountry = (code: string) => void (select.value = code);

export function initCountry(): void {
  select.append(...COUNTRIES.map((c) => option(c.code, c.name)));
  const saved = loadJSON(COUNTRY_KEY);
  setCountry(COUNTRIES.find((c) => c.code === saved)?.code ?? "us");
  select.addEventListener("change", () => saveJSON(COUNTRY_KEY, select.value));
}
