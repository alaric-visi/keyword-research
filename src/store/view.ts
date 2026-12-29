// Which tab and which data sources the visitor is on. All are remembered.

import { createEvent } from "../core/event";
import { loadJSON, saveJSON } from "./storage";

const TABS = ["volumes", "ideas", "trends", "questions", "mysite", "plan"] as const;
const SOURCES = ["seodata", "bing"] as const;
const SITE_SOURCES = ["bing", "google"] as const;
export type Tab = (typeof TABS)[number];
export type Source = (typeof SOURCES)[number];
export type SiteSource = (typeof SITE_SOURCES)[number];

const TAB_KEY = "kx.tab";
const SOURCE_KEY = "kx.source";
const SITE_SOURCE_KEY = "kx.siteSource";

function saved<T extends string>(key: string, options: readonly T[]): T {
  const value = loadJSON(key);
  return options.find((o) => o === value) ?? options[0];
}

export const view = { tab: saved(TAB_KEY, TABS), source: saved(SOURCE_KEY, SOURCES), siteSource: saved(SITE_SOURCE_KEY, SITE_SOURCES) };
export const tabChanged = createEvent();
export const sourceChanged = createEvent();
/** My site has a source of its own. */
export const siteSourceChanged = createEvent();

export function setTab(tab: Tab): void {
  view.tab = tab;
  saveJSON(TAB_KEY, tab);
  tabChanged.emit();
}

export function setSource(source: Source): void {
  view.source = source;
  saveJSON(SOURCE_KEY, source);
  sourceChanged.emit();
}

export function setSiteSource(source: SiteSource): void {
  view.siteSource = source;
  saveJSON(SITE_SOURCE_KEY, source);
  siteSourceChanged.emit();
}

export const showingBingVolumes = () => view.tab === "volumes" && view.source === "bing";
