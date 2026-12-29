// Breaking keywords into comparable words. The endings and word lists are English;
// other languages still match on whole words.

const UNSPACED = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}]/u;

/** Lower-case words, keeping signs that matter in names such as "c++" and "c#". */
export function words(text: string): string[] {
  const lower = text.normalize("NFKC").toLowerCase().replace(/['’]s\b/g, "");
  if (UNSPACED.test(lower)) {
    return [...new Intl.Segmenter(undefined, { granularity: "word" }).segment(lower)].filter((s) => s.isWordLike).map((s) => s.segment);
  }
  return lower.match(/[\p{L}\p{M}\p{N}]+[+#]*/gu) ?? [];
}

const NOT_PLURAL = new Set(["news", "always", "series", "kubernetes", "analytics", "sales"]);

/** "panels" and "panel" are the same search; "washer" and "washing" are not. */
export function singular(word: string): string {
  if (word.length < 4 || NOT_PLURAL.has(word) || /(ss|us|is)$/.test(word)) return word;
  if (/[^aeiou]ies$/.test(word) && word.length > 4) return `${word.slice(0, -3)}y`;
  if (/(x|ch|sh|ss|zz)es$/.test(word)) return word.slice(0, -2);
  return word.replace(/s$/, "");
}

/** Tried in order, as long as four letters are left. */
const ENDINGS = [/at(?:ion|or)$/, /(?:ion|ing|er|or|ed)$/];

/** The part related forms share: "installer" and "installation" both give "instal". */
export function stem(word: string): string {
  const one = singular(word);
  const short = ENDINGS.map((ending) => one.replace(ending, "")).find((s) => s !== one && s.length >= 4);
  return short ? short.replace(/(.)\1$/, "$1") : one;
}

export const GRAMMAR = new Set("a an the of in on at for and or is are be do does did it my your".split(" "));

/** Words that say what someone wants to do with a topic, not what the topic is. */
const ASIDE = new Set(
  "how what why when where which who can should will to from with near me best top good cheap cheapest free online buy review reviews guide tutorial vs versus".split(" "),
);

const isYear = (word: string) => /^20\d\d$/.test(word);

/** The words a keyword is about, as stems. A keyword made only of other words keeps them all. */
export function themeOf(keyword: string): Set<string> {
  const all = words(keyword);
  const theme = all.filter((w) => !GRAMMAR.has(w) && !ASIDE.has(w) && !isYear(w));
  return new Set((theme.length ? theme : all).map(stem));
}

/** The topic itself, for looking it up elsewhere: "how do solar panels work" gives "solar panels work". */
export function subjectOf(keyword: string): string {
  const kept = keyword.split(" ").filter((w) => !ASIDE.has(w.toLowerCase()) && !isYear(w));
  while (kept.length && GRAMMAR.has(kept[0].toLowerCase())) kept.shift();
  return kept.join(" ") || keyword;
}
