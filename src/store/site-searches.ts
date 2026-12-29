// The searches last loaded on My site, for the client report.
// Kept in memory only, and only for the project that was open, because another project may be another client's.

import { createEvent } from "../core/event";
import type { SiteQuery } from "../core/site-opportunities";
import type { Figures } from "../core/site-period";
import { currentProject } from "./projects";

const ENGINES = ["Google", "Bing"] as const; // Google first, because it has far more searches.
export type Engine = (typeof ENGINES)[number];

export interface SiteSearches {
  engine: Engine;
  site: string;
  /** What the figures cover, e.g. "Nov 23, 2026 to Dec 20, 2026". */
  dates: string;
  /** The whole site's, including searches the engine keeps private. */
  totals: Figures;
  searches: SiteQuery[];
  /** Which dates the changes compare, or null when they can't be compared. */
  comparison: { latest: string; earlier: string } | null;
}

const kept: Record<Engine, Map<string, SiteSearches>> = { Google: new Map(), Bing: new Map() };
export const siteSearchesChanged = createEvent();

/** `project` is the one that was open when the searches were asked for. */
export function keepSiteSearches(project: string, found: SiteSearches): void {
  kept[found.engine].set(project, found);
  siteSearchesChanged.emit();
}

export function forgetSiteSearches(engine: Engine): void {
  kept[engine].clear();
  siteSearchesChanged.emit();
}

/** The open project's, or null when none have been loaded. */
export const siteSearches = (): SiteSearches | null => ENGINES.map((e) => kept[e].get(currentProject().id)).find((s) => s !== undefined) ?? null;
