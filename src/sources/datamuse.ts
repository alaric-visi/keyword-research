// Datamuse (https://www.datamuse.com/api/): free, no key, CORS-enabled.
// It's a word database rather than search data, so we use it for synonym
// swaps: "headless cms" -> "headless content management system".
// It works on English words only.

const BASE = "https://api.datamuse.com/words";

const STOPWORDS = new Set([
  "a", "an", "the", "and", "or", "for", "of", "to", "in", "on", "with", "without", "vs", "is", "are",
  "how", "what", "why", "when", "where", "which", "who", "can", "do", "does", "my", "your", "best", "near",
]);

interface DatamuseWord {
  word: string;
  score?: number;
  tags?: string[];
}

async function words(params: Record<string, string>): Promise<DatamuseWord[]> {
  const res = await fetch(`${BASE}?${new URLSearchParams(params)}`);
  if (!res.ok) throw new Error(`Datamuse returned HTTP ${res.status}`);
  return (await res.json()) as DatamuseWord[];
}

export interface Variant {
  keyword: string;
  /** e.g. "cms → content management system" */
  note: string;
}

/**
 * Swaps each meaningful word in the phrase for its synonyms. "Means like"
 * results tagged as synonyms, ranked using the rest of the phrase as context,
 * come first; strict synonyms (rel_syn) fill in. Datamuse has no idea which
 * sense is meant, so callers should check variants against real searches.
 */
export async function synonymVariants(phrase: string, perWord = 5): Promise<Variant[]> {
  const tokens = phrase.toLowerCase().split(/\s+/).filter(Boolean);
  const targets = [...new Set(tokens.filter((t) => t.length > 2 && !STOPWORDS.has(t) && /^[a-z-]+$/.test(t)))].slice(0, 4);

  const out: Variant[] = [];
  const seen = new Set<string>([phrase.toLowerCase()]);

  await Promise.all(
    targets.map(async (word) => {
      const context = tokens.filter((t) => t !== word && !STOPWORDS.has(t)).slice(0, 5).join(" ");
      const [ml, syn] = await Promise.all([
        words(context ? { ml: word, topics: context, max: "20" } : { ml: word, max: "20" }),
        words({ rel_syn: word, max: "10" }),
      ]);
      const candidates = [
        ...ml.filter((w) => w.tags?.includes("syn")).map((w) => w.word),
        ...syn.map((w) => w.word),
      ];
      let added = 0;
      for (const repl of candidates) {
        if (added >= perWord) break;
        if (repl === word || repl.includes(word) || !/^[a-z][a-z -]*$/.test(repl)) continue;
        const keyword = tokens.map((t) => (t === word ? repl : t)).join(" ");
        if (seen.has(keyword)) continue;
        seen.add(keyword);
        out.push({ keyword, note: `${word} → ${repl}` });
        added++;
      }
    }),
  );
  return out;
}
