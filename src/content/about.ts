// What the About box says. The page's structured data for search engines is built
// from the same text, so the two can't drift apart. vite.config.ts fills in index.html.

interface Mode {
  name: string;
  gives: string;
  source: string;
  key: string;
}

const MODES: Mode[] = [
  {
    name: "Volumes",
    gives: "Monthly search volume, cost per click, ad competition and related keywords for 50+ countries",
    source: "seodata.dev",
    key: "Free key recommended (50/day & 500/month; 20/day without key)",
  },
  {
    name: "Volumes (Bing)",
    gives: "Weekly Bing impressions, broad impressions and a four-week trend",
    source: "Bing Webmaster Tools",
    key: "Bing API key required",
  },
  {
    name: "Ideas",
    gives: "Long-tail ideas merged from autocomplete, synonym swaps and related searches",
    source: "Google, YouTube and DuckDuckGo autocomplete, Datamuse, Bing",
    key: "Bing API key required for Bing related",
  },
  {
    name: "Trends",
    gives: "Three years of monthly interest with growth, peak month and seasonality, for one topic or up to three compared",
    source: "Wikimedia Pageviews API",
    key: "None",
  },
  {
    name: "Questions",
    gives: "Questions people search for, grouped by how, what, why and so on, plus real discussions",
    source: "Google autocomplete, Stack Exchange, Hacker News",
    key: "None",
  },
  {
    name: "My site",
    gives: "The searches your own site appears for, with clicks, CTR and position, and which are within reach, rising or falling. With Google, also your pages and where they compete with each other",
    source: "Google Search Console, Bing Webmaster Tools",
    key: "Google sign-in, or a Bing API key",
  },
  {
    name: "Plan",
    gives: "Your project's keywords grouped into topics, with search intent, a priority score, content briefs and a client report",
    source: "Your keywords, plus Wikipedia for trends, Google autocomplete for briefs and DataForSEO for ranking difficulty",
    key: "None, except a paid DataForSEO account for ranking difficulty",
  },
];

const FAQ: { question: string; answer: string }[] = [
  {
    question: "Which API keys do I need to enter?",
    answer:
      "None to start with. Ideas, Trends and Questions work without a key, and Volumes gives you 20 lookups a day. You can add two keys under API keys: a free seodata.dev key, which raises that to 50 lookups a day and 500 a month, and a Bing Webmaster Tools key, which is needed for Bing volumes, Bing related ideas and your site's Bing searches. Google Search Console uses a Google sign-in instead of a key. Ranking difficulty is optional and needs a paid DataForSEO account.",
  },
  {
    question: "Is it free?",
    answer:
      "Yes, apart from ranking difficulty, which is optional: DataForSEO charges your own account for it, and you see the cost before each check. Every other data source has a free tier. Without a seodata.dev key you get 20 volume lookups a day; a free key raises that to 50 a day and 500 a month. Ideas, Trends and Questions use no volume lookups at all.",
  },
  {
    question: "Where do my API keys go?",
    answer:
      "Keys are stored only in your browser. Your seodata.dev key is sent straight from your browser to seodata.dev. Bing does not allow direct browser requests, so your Bing key passes through a small proxy on this site that forwards it to Bing and never stores or logs it. A DataForSEO login works the same way. Keys are kept for the current tab unless you tick “Remember key on this device”.",
  },
  {
    question: "What happens to my Google Search Console data?",
    answer:
      "It is read when you ask for a report, shown on this page and not stored on this site's server. Access is read-only. The connection is kept for 30 days in an encrypted cookie that scripts on the page can't read, and Disconnect cancels it with Google. Google searches you add to a project are saved in your browser. If you look up their volume, those searches are sent to seodata.dev.",
  },
  {
    question: "Why don't my Google searches add up to the total?",
    answer:
      "Google leaves out rare searches to protect the people who made them, but counts them in the total. My site shows Google's full total at the top, and says how much of it the list covers.",
  },
  {
    question: "Why does Bing show smaller numbers?",
    answer:
      "Bing reports impressions on Bing only, which has a much smaller share of searches than Google. Use it for relative comparisons and trends rather than absolute demand.",
  },
  {
    question: "Are Wikipedia pageviews search volume?",
    answer:
      "No. Trends and the coloured strip on Volumes use them. They measure interest in a topic, which makes them good for spotting growth, decline and seasonality. The country you choose picks the Wikipedia language.",
  },
  {
    question: "How is the priority score worked out?",
    answer:
      "Volume, cost per click, search intent and trend each earn 0 to 100 points, and the score is their average using weights you can change on Plan. Ranking difficulty joins them once you check it. Your Google position can count too, but its weight starts at 0. A part with no data is left out, never guessed. The trend is compared with Wikipedia as a whole, because its overall traffic rises and falls too.",
  },
  {
    question: "What is ranking difficulty?",
    answer:
      "DataForSEO's estimate, from 0 (easy) to 100 (hard), of how hard it is to reach Google's first ten results for a keyword. It is worked out from the links to the pages that rank there now, and is not a Google figure. It needs your own DataForSEO account, which charges about $0.13 for 1,000 keywords. Figures are saved with your project and only offered again after six months. The keywords you check are sent to DataForSEO.",
  },
  {
    question: "Why is a topic's total lower than its keywords added together?",
    answer:
      "Data providers often give close variants, such as “static site generator” and “static site generation”, the same figures, because they are counted as one search. Plan counts each of those groups once, so the same demand is not added up several times.",
  },
  {
    question: "Where are my projects and keywords saved?",
    answer:
      "In this browser only. They do not follow you to another browser or device, and clearing this site's data removes them, so make a backup now and then: open Projects and choose “Back up all projects”. The file can be restored here or in another browser. It holds everything except your API keys.",
  },
  {
    question: "How are synonym swaps chosen?",
    answer:
      "Datamuse suggests synonyms for each word and the tool only keeps a swap when Google autocomplete shows that people actually search for it. Some results still drift in meaning, so review them before you use them.",
  },
];

const escapeHtml = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** JSON that is safe inside a <script> element. */
const json = (value: unknown) => JSON.stringify(value).replace(/</g, "\\u003c");

const modeRow = ({ name, gives, source, key }: Mode) =>
  `<tr><td><strong>${escapeHtml(name)}</strong></td>${[gives, source, key].map((text) => `<td>${escapeHtml(text)}</td>`).join("")}</tr>`;

const BLOCKS: Record<string, string> = {
  "mode-rows": MODES.map(modeRow).join("\n"),
  "faq-items": FAQ.map(({ question, answer }) => `<details><summary>${escapeHtml(question)}</summary><p>${escapeHtml(answer)}</p></details>`).join("\n"),
  "mode-list": json(MODES.map(({ name, gives }) => `${name}: ${gives}`)),
  "faq-list": json(FAQ.map(({ question, answer }) => ({ "@type": "Question", name: question, acceptedAnswer: { "@type": "Answer", text: answer } }))),
};

/** Replaces each {{name}} in index.html. An unknown name stops the build. */
export const fillAbout = (page: string) =>
  page.replace(/\{\{([\w-]+)\}\}/g, (_, name: string) => {
    if (!Object.hasOwn(BLOCKS, name)) throw new Error(`index.html asks for unknown text: ${name}`);
    return BLOCKS[name];
  });
