// What someone searching a keyword probably wants. These are simple rules on English
// words, so the visitor can always choose something else.

export const INTENTS = ["informational", "commercial", "transactional", "navigational"] as const;
export type Intent = (typeof INTENTS)[number];

export const INTENT_LABEL: Record<Intent, string> = {
  informational: "Informational",
  commercial: "Commercial",
  transactional: "Transactional",
  navigational: "Navigational",
};

export const isIntent = (v: unknown): v is Intent => INTENTS.some((i) => i === v);

/** Tried in order; the first match wins. */
const RULES: [Intent, RegExp][] = [
  ["navigational", /\b(log ?in|sign ?in|official site|customer service|contact number|phone number|opening times|opening hours)\b|\w\.(?:com|org|net|io|dev|co\.uk)\b/],
  ["transactional", /\b(where (?:to|can i) buy)\b/],
  ["commercial", /\b(which|best|top \d+|top rated)\b/],
  ["informational", /^(how|what|why|when|where|who|is|are|can|does|do|should|will)\b/],
  ["transactional", /\b(buy|order|for sale|coupon|discount|deals?|cheap|cheapest|near me|hire|quotes?|download|shop|subscribe|book)\b/],
  ["commercial", /\b(top|vs|versus|reviews?|compare|comparison|alternatives?|prices?|pricing|costs?|companies|services?|agency|software|tools?)\b/],
  ["informational", /\b(how to|guide|tutorial|examples?|meaning|definition|ideas|tips|learn|explained|checklist|recipes?|diagram|benefits|history)\b/],
];

export interface IntentGuess {
  intent: Intent;
  /** The words that decided it. */
  because: string;
}

/** Null when no rule matches, as for most one- and two-word topics. */
export function guessIntent(keyword: string): IntentGuess | null {
  const text = keyword.toLowerCase();
  for (const [intent, rule] of RULES) {
    const match = rule.exec(text);
    if (match) return { intent, because: match[0] };
  }
  return null;
}
