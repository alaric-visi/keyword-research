// Real questions and discussions people post about a topic.
// Stack Exchange API: free, CORS-enabled, 300 requests/day per IP without a key.
// Hacker News via Algolia: free, CORS-enabled, no key.

import { decodeEntities } from "../ui";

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

export async function searchStackExchange(
  q: string,
  site: string,
): Promise<{ items: Discussion[]; quotaRemaining: number | null }> {
  const params = new URLSearchParams({ q, site, sort: "relevance", order: "desc", pagesize: "25" });
  const res = await fetch(`https://api.stackexchange.com/2.3/search/advanced?${params}`);
  const body = (await res.json()) as {
    items?: {
      title: string;
      link: string;
      score: number;
      answer_count: number;
      view_count: number;
      is_answered: boolean;
      tags: string[];
      creation_date: number;
    }[];
    quota_remaining?: number;
    error_message?: string;
    error_name?: string;
  };
  if (!res.ok || body.error_message) {
    if (body.error_name === "throttle_violation" || res.status === 429 || body.quota_remaining === 0) {
      throw new Error("Stack Exchange's daily limit for your connection (300 requests) has been reached.");
    }
    throw new Error(body.error_message ?? `Stack Exchange returned HTTP ${res.status}`);
  }
  return {
    quotaRemaining: body.quota_remaining ?? null,
    items: (body.items ?? []).map((i) => ({
      title: decodeEntities(i.title),
      link: i.link,
      score: i.score,
      comments: i.answer_count,
      views: i.view_count,
      answered: i.is_answered,
      tags: i.tags,
      date: new Date(i.creation_date * 1000).toISOString(),
    })),
  };
}

export async function searchHackerNews(q: string, askOnly: boolean): Promise<Discussion[]> {
  const params = new URLSearchParams({ query: q, tags: askOnly ? "ask_hn" : "story", hitsPerPage: "25" });
  const res = await fetch(`https://hn.algolia.com/api/v1/search?${params}`);
  if (!res.ok) throw new Error(`Hacker News search returned HTTP ${res.status}`);
  const body = (await res.json()) as {
    hits?: { title: string | null; url: string | null; points: number | null; num_comments: number | null; objectID: string; created_at: string }[];
  };
  return (body.hits ?? [])
    .filter((h) => h.title)
    .map((h) => ({
      title: h.title!,
      link: `https://news.ycombinator.com/item?id=${h.objectID}`,
      score: h.points ?? 0,
      comments: h.num_comments ?? 0,
      date: h.created_at,
    }));
}
