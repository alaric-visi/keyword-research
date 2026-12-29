// Grouping a list of keywords into topics, and near-duplicates within each topic, so
// that the same demand isn't counted more than once.

import type { Row } from "./research-list";
import { sum } from "./sum";
import { GRAMMAR, singular, stem, themeOf, words } from "./words";

/** Keywords that are the same search in different words. */
export interface Variants {
  main: Row;
  others: Row[];
}

export interface Topic {
  /** The main keyword's row id. */
  id: string;
  main: Row;
  groups: Variants[];
  keywords: Row[];
  /** Monthly searches, counting each group of near-duplicates once. Null when none are known. */
  demand: number | null;
  /** Average cost per click, weighted by volume. */
  cpc: number | null;
}

/** Busiest first, then the visitor's own searches, then the shortest. */
const byImportance = (a: Row, b: Row) =>
  (b.volume ?? -1) - (a.volume ?? -1) ||
  Number(b.source === "seed") - Number(a.source === "seed") ||
  a.keyword.length - b.keyword.length ||
  a.keyword.localeCompare(b.keyword);

/** Equal for the same words in singular or plural, in any order unless the order matters ("pdf to word"). */
function signature(keyword: string): string {
  const all = words(keyword);
  const kept = all.filter((w) => !GRAMMAR.has(w)).map(singular);
  if (!all.some((w) => ["to", "from", "into", "vs", "versus", "or"].includes(w))) kept.sort();
  return (kept.length ? kept : all).join(" ");
}

const shared = (a: Set<string>, b: Set<string>) => [...a].filter((w) => b.has(w)).length;

/** Google reports close variants with identical figures, so keywords with matching figures are one search when half their words match too. */
function mostlyShared(a: Set<string>, b: Set<string>): boolean {
  const both = shared(a, b);
  return both * 2 >= a.size + b.size - both;
}

function groupBy<T>(items: T[], key: (item: T) => string | null): T[][] {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const k = key(item);
    if (k === null) continue;
    const group = groups.get(k);
    if (group) group.push(item);
    else groups.set(k, [item]);
  }
  return [...groups.values()];
}

export function groupVariants(rows: Row[]): Variants[] {
  const leader = new Map(rows.map((r) => [r, r]));
  const find = (r: Row): Row => (leader.get(r) === r ? r : find(leader.get(r)!));
  const join = (a: Row, b: Row) => leader.set(find(b), find(a));

  for (const [first, ...rest] of groupBy(rows, (r) => `${r.country}:${signature(r.keyword)}`)) for (const row of rest) join(first, row);
  for (const alike of groupBy(rows, (r) => (r.volume && r.cpc ? `${r.country}:${r.volume}:${r.cpc}` : null))) {
    const stems = alike.map((r) => new Set(words(r.keyword).map(stem)));
    alike.forEach((a, i) => {
      for (let j = i + 1; j < alike.length; j++) if (find(a) !== find(alike[j]) && mostlyShared(stems[i], stems[j])) join(a, alike[j]);
    });
  }
  return groupBy(rows, (r) => find(r).id).map((group) => {
    const [main, ...others] = group.sort(byImportance);
    return { main, others };
  });
}

/** How much two keywords must have in common, from 0 to 1, to share a topic. */
const ALIKE = 0.45;

/**
 * Each group joins the topic whose main keyword it has most in common with, or starts
 * its own. Words found in most of the list count for little, so a project about solar
 * panels isn't one big topic called "solar panels".
 */
export function buildTopics(rows: Row[]): Topic[] {
  const groups = groupVariants(rows).sort((a, b) => byImportance(a.main, b.main));
  const themes = new Map(groups.map((g) => [g, themeOf(g.main.keyword)]));
  const uses = new Map<string, number>();
  for (const theme of themes.values()) for (const w of theme) uses.set(w, (uses.get(w) ?? 0) + 1);
  const worth = new Map([...uses].map(([w, n]) => [w, Math.log(1 + groups.length / n)]));
  /** The worth of the words in both, as a share of the worth of all their words. */
  const likeness = (a: Set<string>, b: Set<string>) => {
    let [both, all] = [0, 0];
    for (const w of a) {
      all += worth.get(w)!;
      if (b.has(w)) both += worth.get(w)!;
    }
    for (const w of b) if (!a.has(w)) all += worth.get(w)!;
    return both / all;
  };

  const topics: Variants[][] = [];
  /** Which topics' main keywords use each word, because only those can have anything in common. */
  const using = new Map<string, number[]>();
  for (const group of groups) {
    const theme = themes.get(group)!;
    const related = [...new Set([...theme].flatMap((w) => using.get(w) ?? []))].sort((a, b) => a - b);
    let best: Variants[] | null = null;
    let bestLikeness = ALIKE;
    for (const topic of related.map((i) => topics[i])) {
      if (topic[0].main.country !== group.main.country) continue;
      const alike = likeness(themes.get(topic[0])!, theme);
      if (alike >= bestLikeness && (alike > bestLikeness || !best)) [best, bestLikeness] = [topic, alike];
    }
    if (best) {
      best.push(group);
      continue;
    }
    for (const w of theme) using.set(w, [...(using.get(w) ?? []), topics.length]);
    topics.push([group]);
  }
  return topics.map(describe);
}

function describe(groups: Variants[]): Topic {
  const { main } = groups[0];
  const known = groups.filter((g) => g.main.volume !== null).map((g) => g.main);
  const priced = known.filter((r) => r.cpc !== null);
  const searches = sum(priced, (r) => r.volume!);
  return {
    id: main.id,
    main,
    groups,
    keywords: groups.flatMap((g) => [g.main, ...g.others]),
    demand: known.length ? sum(known, (r) => r.volume!) : null,
    cpc: !priced.length ? null : searches ? sum(priced, (r) => r.cpc! * r.volume!) / searches : priced[0].cpc,
  };
}
