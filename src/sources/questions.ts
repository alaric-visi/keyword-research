// Real questions and discussions people post about a topic.
// Stack Exchange API: free, CORS-enabled, 300 requests/day per IP without a key.
// Hacker News via Algolia: free, CORS-enabled, no key.

import { isDate, isNumber, isRecord, isText, isWebUrl, records, texts } from "../core/guards";
import { request } from "../core/http";
import { decodeEntities } from "./html-text";

export interface Discussion {
  title: string;
  link: string;
  score: number;
  comments: number;
  views?: number;
  answered?: boolean;
  tags?: string[];
  /** ISO date */
  date: string;
}

export const SE_SITES: { id: string; name: string }[] = [
  { id: "stackoverflow", name: "Stack Overflow" },
  { id: "webmasters", name: "Webmasters" },
  { id: "superuser", name: "Super User" },
  { id: "softwareengineering", name: "Software Engineering" },
  { id: "ux", name: "User Experience" },
  { id: "wordpress", name: "WordPress" },
  { id: "serverfault", name: "Server Fault" },
  { id: "money", name: "Personal Finance & Money" },
  { id: "cooking", name: "Seasoned Advice (cooking)" },
  { id: "diy", name: "Home Improvement" },
  { id: "travel", name: "Travel" },
];

const count = (v: unknown) => (isNumber(v) ? v : 0);

export async function searchStackExchange(
  q: string,
  site: string,
  signal?: AbortSignal,
): Promise<{ items: Discussion[]; quotaRemaining: number | null }> {
  const params = new URLSearchParams({ q, site, sort: "relevance", order: "desc", pagesize: "25" });
  const res = await request(`https://api.stackexchange.com/2.3/search/advanced?${params}`, { service: "Stack Exchange", signal });
  const body = isRecord(res.json) ? res.json : {};
  if (!res.ok || body.error_message || !Array.isArray(body.items)) {
    if (body.error_name === "throttle_violation" || res.status === 429 || body.quota_remaining === 0) {
      throw new Error("Stack Exchange's daily limit for your connection (300 requests) has been reached.");
    }
    throw new Error(isText(body.error_message) ? body.error_message : `Stack Exchange returned an unexpected response (HTTP ${res.status}).`);
  }
  return {
    quotaRemaining: isNumber(body.quota_remaining) ? body.quota_remaining : null,
    items: records(body.items).flatMap((i) =>
      isText(i.title) && isWebUrl(i.link) && isNumber(i.creation_date)
        ? [
            {
              title: decodeEntities(i.title),
              link: i.link,
              score: count(i.score),
              comments: count(i.answer_count),
              views: count(i.view_count),
              answered: i.is_answered === true,
              tags: texts(i.tags),
              date: new Date(i.creation_date * 1000).toISOString(),
            },
          ]
        : [],
    ),
  };
}

export async function searchHackerNews(q: string, askOnly: boolean, signal?: AbortSignal): Promise<Discussion[]> {
  const params = new URLSearchParams({ query: q, tags: askOnly ? "ask_hn" : "story", hitsPerPage: "25" });
  const res = await request(`https://hn.algolia.com/api/v1/search?${params}`, { service: "Hacker News", retries: 1, signal });
  if (!res.ok || !isRecord(res.json)) throw new Error(`Hacker News search returned an unexpected response (HTTP ${res.status}).`);
  return records(res.json.hits).flatMap((h) =>
    isText(h.title) && isText(h.objectID) && isDate(h.created_at)
      ? [
          {
            title: h.title,
            link: `https://news.ycombinator.com/item?id=${encodeURIComponent(h.objectID)}`,
            score: count(h.points),
            comments: count(h.num_comments),
            date: h.created_at,
          },
        ]
      : [],
  );
}
