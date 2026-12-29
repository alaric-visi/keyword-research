// The priority score. Every part is worth 0 to 100 points, and the score is their
// average using the visitor's weights. A part with no data is left out, not guessed.

import { isNumber, isRecord } from "./guards";
import type { Intent } from "./intent";
import { inWords } from "./keywords";
import { sum } from "./sum";

export const PARTS = ["volume", "cpc", "intent", "trend", "difficulty", "position"] as const;
export type Part = (typeof PARTS)[number];
export type Weights = Record<Part, number>;

export const PART_LABEL: Record<Part, string> = { volume: "Volume", cpc: "CPC", intent: "Intent", trend: "Trend", difficulty: "Difficulty", position: "Google position" };
/**
 * Position starts at 0, so that it only changes scores once the visitor asks for it.
 * Difficulty has no figures until the visitor pays for them, so asking is enough.
 */
export const DEFAULT_WEIGHTS: Weights = { volume: 40, cpc: 20, intent: 25, trend: 15, difficulty: 20, position: 0 };

export function readWeights(v: unknown): Weights {
  const saved = isRecord(v) ? v : {};
  const weight = (part: Part) => {
    const w = saved[part];
    return isNumber(w) && w >= 0 && w <= 100 ? w : DEFAULT_WEIGHTS[part];
  };
  return { volume: weight("volume"), cpc: weight("cpc"), intent: weight("intent"), trend: weight("trend"), difficulty: weight("difficulty"), position: weight("position") };
}

export interface Signals {
  /** Monthly searches. */
  volume: number | null;
  /** US dollars. */
  cpc: number | null;
  intent: Intent | null;
  /** Year on year against Wikipedia as a whole, e.g. 0.1 for 10% better. */
  trend: number | null;
  /** From 0 (easy) to 100 (hard). */
  difficulty: number | null;
  /** Average position in Google. */
  position: number | null;
}

const INTENT_POINTS: Record<Intent, number> = { transactional: 100, commercial: 75, informational: 40, navigational: 10 };

/** Pages just short of the top have the most to gain; those already there have little. */
const positionPoints = (position: number) => (position < 4 ? 20 : position <= 10 ? 100 : position <= 20 ? 75 : position <= 50 ? 40 : 20);

const clamp = (n: number) => Math.max(0, Math.min(100, n));

/** What each part's points mean, shown beside the weights. Keep in step with `pointsFor`. */
export const PART_RULE: Record<Part, string> = {
  volume: "20 points for each extra digit: 100 searches a month is 40, 1,000 is 60, 100,000 or more is 100",
  cpc: "10 points for each dollar, up to 100 at $10",
  intent: "Transactional 100, commercial 75, informational 40, navigational 10",
  trend: "50 when views moved like Wikipedia as a whole over the year, 100 when they did half as well again, 0 when half as well",
  difficulty: "100 less the difficulty: 100 for the easiest, 0 for the hardest. Needs a DataForSEO account, which charges for each check",
  position: "4 to 10 is 100, 11 to 20 is 75, 21 to 50 is 40, and 1 to 3 or below 50 is 20. Needs your Google searches, loaded on My site",
};

function pointsFor({ volume, cpc, intent, trend, difficulty, position }: Signals): Record<Part, number | null> {
  return {
    volume: volume === null ? null : clamp(volume > 0 ? Math.log10(volume) * 20 : 0),
    cpc: cpc === null ? null : clamp(cpc * 10),
    intent: intent && INTENT_POINTS[intent],
    trend: trend === null ? null : clamp(50 + trend * 100),
    difficulty: difficulty === null ? null : clamp(100 - difficulty),
    position: position === null ? null : positionPoints(position),
  };
}

export interface Priority {
  /** Null without a search volume, because the rest says nothing about demand. */
  score: number | null;
  points: Record<Part, number | null>;
  /** Parts with a weight but no data. */
  missing: Part[];
}

export function priority(signals: Signals, weights: Weights): Priority {
  const points = pointsFor(signals);
  const wanted = PARTS.filter((p) => weights[p] > 0);
  const known = wanted.filter((p) => points[p] !== null);
  const total = sum(known, (p) => weights[p]);
  const score = points.volume === null || !total ? null : sum(known, (p) => points[p]! * weights[p]) / total;
  return { score, points, missing: wanted.filter((p) => points[p] === null) };
}

/** The sum behind a score, e.g. "volume 60 × 53% + CPC 42 × 47% = 52". */
export function explainPriority({ score, points, missing }: Priority, weights: Weights): string {
  if (score === null) return points.volume === null ? "No score yet, because the search volume isn't known." : "No score, because every weight is 0.";
  const used = PARTS.filter((p) => weights[p] > 0 && points[p] !== null);
  const total = sum(used, (p) => weights[p]);
  const sums = used.map((p) => `${PART_LABEL[p]} ${Math.round(points[p]!)} × ${Math.round((weights[p] / total) * 100)}%`);
  const gaps = missing.length ? ` No data for ${inWords(missing.map((p) => (p === "cpc" || p === "position" ? PART_LABEL[p] : p)), "or")}, so the other weights share its part.` : "";
  return `${sums.join(" + ")} = ${Math.round(score)}.${gaps}`;
}
