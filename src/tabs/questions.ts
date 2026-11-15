// Questions tab: Stack Exchange questions and Hacker News discussions.

import { SE_SITES, searchHackerNews, searchStackExchange, type Discussion } from "../sources/questions";
import { $, downloadCsv, fmtCompact, fmtDate, h, type TabContext } from "../ui";

export function createQuestionsTab(ctx: TabContext) {
  const siteSelect = $<HTMLSelectElement>("seSite");
  for (const s of SE_SITES) siteSelect.append(h("option", { value: s.id, textContent: s.name }));
  const exportBtn = $<HTMLButtonElement>("questionsExport");

  let se: Discussion[] = [];
  let hn: Discussion[] = [];
  let lastQuery = "";

  function item(d: Discussion, kind: "se" | "hn"): HTMLLIElement {
    const plural = (n: number, one: string, many: string) => `${fmtCompact.format(n)} ${Math.abs(n) === 1 ? one : many}`;
    const meta: (string | HTMLElement)[] = [
      kind === "se" ? plural(d.score, "vote", "votes") : plural(d.score, "point", "points"),
      `${fmtCompact.format(d.comments)} ${kind === "se" ? (d.comments === 1 ? "answer" : "answers") : "comments"}`,
    ];
    if (d.views !== undefined) meta.push(`${fmtCompact.format(d.views)} views`);
    meta.push(fmtDate.format(new Date(d.date)));
    return h(
      "li",
      { className: d.answered === false ? "unanswered" : "" },
      h("a", { href: d.link, target: "_blank", rel: "noopener", textContent: d.title }),
      h(
        "div",
        { className: "q-meta" },
        ...meta.flatMap((m, i) => (i ? [" · ", m] : [m])),
        d.answered === false ? h("span", { className: "tag open", textContent: "Unanswered" }) : null,
      ),
      d.tags?.length ? h("div", { className: "q-tags" }, ...d.tags.slice(0, 5).map((t) => h("span", { className: "q-tag", textContent: t }))) : null,
    );
  }

  function renderList(id: string, items: Discussion[], kind: "se" | "hn", error?: string): void {
    const el = $(id);
    if (error) el.replaceChildren(h("li", { className: "muted", textContent: error }));
    else if (!items.length) el.replaceChildren(h("li", { className: "muted", textContent: "Nothing found." }));
    else el.replaceChildren(...items.map((d) => item(d, kind)));
  }

  exportBtn.addEventListener("click", () =>
    downloadCsv(
      "questions",
      ["source", "title", "link", "score", "answers_or_comments", "views", "answered", "date", "tags"],
      [
        ...se.map((d) => [siteSelect.value, d.title, d.link, d.score, d.comments, d.views, d.answered, d.date.slice(0, 10), d.tags?.join("; ")]),
        ...hn.map((d) => ["hackernews", d.title, d.link, d.score, d.comments, null, null, d.date.slice(0, 10), null]),
      ],
    ),
  );

  async function run(seeds: string[]): Promise<void> {
    const q = seeds[0];
    lastQuery = q;
    const site = siteSelect.value;
    const askOnly = $<HTMLInputElement>("hnAsk").checked;
    ctx.setBusy(true);
    ctx.setStatus(`Searching ${SE_SITES.find((s) => s.id === site)?.name ?? site} and Hacker News…`);
    const [seRes, hnRes] = await Promise.allSettled([searchStackExchange(q, site), searchHackerNews(q, askOnly)]);
    ctx.setBusy(false);

    se = seRes.status === "fulfilled" ? seRes.value.items : [];
    hn = hnRes.status === "fulfilled" ? hnRes.value : [];
    renderList("seList", se, "se", seRes.status === "rejected" ? (seRes.reason as Error).message : undefined);
    renderList("hnList", hn, "hn", hnRes.status === "rejected" ? (hnRes.reason as Error).message : undefined);

    const quota = seRes.status === "fulfilled" ? seRes.value.quotaRemaining : null;
    $("seMeta").textContent = quota !== null ? `${quota} requests left today` : "";
    $("hnMeta").textContent = askOnly ? "Ask HN only" : "";

    $("questionsResults").hidden = false;
    $("questionsEmpty").hidden = true;
    exportBtn.disabled = !se.length && !hn.length;
    const unanswered = se.filter((d) => d.answered === false).length;
    ctx.setStatus(
      `${se.length} questions and ${hn.length} discussions for “${q}”.${unanswered ? ` ${unanswered} questions have no accepted or upvoted answer yet.` : ""}`,
      "ok",
    );
  }

  // Re-run when the options change, if there's already a search.
  siteSelect.addEventListener("change", () => lastQuery && !ctx.isBusy() && void run([lastQuery]));
  $("hnAsk").addEventListener("change", () => lastQuery && !ctx.isBusy() && void run([lastQuery]));

  return { run };
}
