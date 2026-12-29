// Everything the Plan tab shows, worked out from the project's keywords.

import { guessIntent, type Intent } from "./intent";
import { priority, type Priority, type Weights } from "./priority";
import type { Row, Trend } from "./research-list";
import { sum } from "./sum";
import type { Topic } from "./topics";

/** The visitor's choice, or else the rules' guess. Null when neither says. */
export const intentOf = (row: Row): Intent | null => row.intent ?? guessIntent(row.keyword)?.intent ?? null;

export interface PlannedTopic extends Topic {
  /** The main keyword's. */
  intent: Intent | null;
  trend: Trend | null;
  /** The main keyword's, or that of the busiest keyword that has one. */
  difficulty: number | null;
  /** The best Google position of any of its keywords. */
  position: number | null;
  priority: Priority;
}

/** How the topic moved compared with Wikipedia as a whole, e.g. 0 when both fell by a tenth. */
const trendSignal = (trend: Trend | null) => (trend === null || trend.change === null ? null : (1 + trend.change) / (1 + (trend.overall ?? 0)) - 1);

/** Finds a keyword's average position in Google, or null if it isn't known. */
export type PositionOf = (keyword: string) => number | null;

/** A keyword has no trend of its own, so it takes its topic's. */
export const keywordPriority = (row: Row, trend: Trend | null, position: number | null, weights: Weights): Priority =>
  priority({ volume: row.volume, cpc: row.cpc, intent: intentOf(row), trend: trendSignal(trend), difficulty: row.difficulty?.score ?? null, position }, weights);

/** Highest priority first; topics without a score go last. */
export function buildPlan(topics: Topic[], weights: Weights, positionOf: PositionOf = () => null): PlannedTopic[] {
  return topics
    .map((topic) => {
      const intent = intentOf(topic.main);
      const trend = topic.keywords.find((r) => r.trend)?.trend ?? null;
      const difficulty = topic.keywords.find((r) => r.difficulty?.score != null)?.difficulty?.score ?? null;
      const known = topic.keywords.flatMap((r) => positionOf(r.keyword) ?? []);
      const position = known.length ? Math.min(...known) : null;
      return { ...topic, intent, trend, difficulty, position, priority: priority({ volume: topic.demand, cpc: topic.cpc, intent, trend: trendSignal(trend), difficulty, position }, weights) };
    })
    .sort((a, b) => (b.priority.score ?? -1) - (a.priority.score ?? -1) || (b.demand ?? -1) - (a.demand ?? -1));
}

export interface PlanFigures {
  /** Near-duplicates counted once. */
  demand: number | null;
  /** What adding up every keyword would have given. */
  added: number;
}

export function planFigures(topics: PlannedTopic[]): PlanFigures {
  const known = topics.flatMap((t) => t.demand ?? []);
  const added = sum(topics, (t) => sum(t.keywords, (r) => r.volume ?? 0));
  return { demand: known.length ? sum(known, (n) => n) : null, added };
}
