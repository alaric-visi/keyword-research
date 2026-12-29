// Google positions from the searches last loaded on My site, for the Plan tab.
// Kept in memory only, and only for the project that was open, because another project may be another client's.

import { createEvent } from "../core/event";
import type { QueryTotals } from "../core/site-queries";
import { currentProject } from "./projects";

interface SitePositions {
  site: string;
  /** What the positions cover, e.g. "Nov 23 to Dec 20, 2026". */
  dates: string;
  byQuery: Map<string, number>;
}

const byProject = new Map<string, SitePositions>();
export const positionsChanged = createEvent();

const idOf = (query: string) => query.trim().toLowerCase();

/** `project` is the one that was open when the report was asked for. */
export function keepPositions(project: string, site: string, dates: string, searches: QueryTotals[]): void {
  byProject.set(project, { site, dates, byQuery: new Map(searches.map((s) => [idOf(s.query), s.position])) });
  positionsChanged.emit();
}

export function forgetPositions(): void {
  byProject.clear();
  positionsChanged.emit();
}

/** The site and dates the open project's positions are from, or null when there are none. */
export const positionsFrom = (): SitePositions | null => byProject.get(currentProject().id) ?? null;

export const positionOf = (keyword: string): number | null => positionsFrom()?.byQuery.get(idOf(keyword)) ?? null;
