// Ideas tab: long-tail keyword ideas from autocomplete (Google, YouTube,
// DuckDuckGo), Datamuse synonym swaps and Bing related keywords, merged into
// one list. Ticked ideas can be sent to seodata.dev for volumes.

import { explainBingError, getRelatedKeywords } from "../bing";
import { synonymVariants } from "../sources/datamuse";
import { ENGINE_LABEL, expandQueries, getSuggestions, SuggestError, type Engine, type Expansion } from "../sources/suggest";
import { $, downloadCsv, fmtInt, h, makeSortable, mapLimit, markSorted, type TabContext } from "../ui";

type SourceId = Engine | "datamuse" | "bing";

const SOURCE_LABEL: Record<SourceId, string> = { ...ENGINE_LABEL, datamuse: "Synonyms", bing: "Bing" };

interface Idea {
  keyword: string;
  sources: Set<SourceId>;
  bing: number | null;
  note?: string;
}

type SortKey = "keyword" | "sources" | "bing";

export const MAX_SEND = 25;

export function createIdeasTab(ctx: TabContext) {
  const ideas = new Map<string, Idea>();
  const selected = new Set<string>();
  let sort: { key: SortKey; dir: 1 | -1 } = { key: "sources", dir: -1 };
  let lastCountry = "us";

  const results = $("ideasResults");
  const empty = $("ideasEmpty");
  const tbody = $("ideasTbody");
  const filter = $<HTMLInputElement>("ideasFilter");
  const all = $<HTMLInputElement>("ideasAll");
  const sendBtn = $<HTMLButtonElement>("ideasSend");
  const table = results.querySelector("table")!;

  const add = (keyword: string, source: SourceId, extra: Partial<Idea> = {}) => {
    const k = keyword.trim().replace(/\s+/g, " ");
    if (!k) return;
    const id = k.toLowerCase();
    const idea = ideas.get(id) ?? { keyword: k, sources: new Set<SourceId>(), bing: null };
    idea.sources.add(source);
    if (extra.bing !== undefined && extra.bing !== null) idea.bing = Math.max(idea.bing ?? 0, extra.bing);
    if (extra.note && !idea.note) idea.note = extra.note;
    ideas.set(id, idea);
  };

  function visible(): Idea[] {
    const q = filter.value.trim().toLowerCase();
    const list = [...ideas.values()].filter((i) => !q || i.keyword.toLowerCase().includes(q));
    const { key, dir } = sort;
    list.sort((a, b) => {
      let cmp = 0;
      if (key === "keyword") cmp = a.keyword.localeCompare(b.keyword);
      else if (key === "sources") cmp = a.sources.size - b.sources.size;
      else {
        if (a.bing === null || b.bing === null) return (a.bing === null ? 1 : 0) - (b.bing === null ? 1 : 0);
        cmp = a.bing - b.bing;
      }
      return cmp * dir || (b.bing ?? -1) - (a.bing ?? -1) || a.keyword.localeCompare(b.keyword);
    });
    return list;
  }

  function updateSelection(list = visible()): void {
    const n = selected.size;
    sendBtn.disabled = n === 0 || ctx.isBusy();
    sendBtn.textContent = n ? `Get volumes (${Math.min(n, MAX_SEND)})` : "Get volumes";
    sendBtn.title = n > MAX_SEND ? `Only the first ${MAX_SEND} ticked ideas will be looked up` : "Look up on seodata.dev, one lookup each";
    const ids = list.map((i) => i.keyword.toLowerCase());
    const ticked = ids.filter((id) => selected.has(id)).length;
    all.checked = ids.length > 0 && ticked === ids.length;
    all.indeterminate = ticked > 0 && ticked < ids.length;
  }

  function render(): void {
    results.hidden = ideas.size === 0;
    empty.hidden = ideas.size > 0;
    if (!ideas.size) return;
    const list = visible();
    tbody.replaceChildren(
      ...list.map((i) => {
        const id = i.keyword.toLowerCase();
        return h(
          "tr",
          {},
          h(
            "td",
            { className: "col-check" },
            h("input", { type: "checkbox", checked: selected.has(id), ariaLabel: `Select ${i.keyword}`, dataset: { id } }),
          ),
          h(
            "td",
            { className: "col-kw" },
            h("span", { className: "kw", textContent: i.keyword }),
            i.note ? h("span", { className: "note", textContent: i.note }) : null,
          ),
          h("td", {}, h("span", { className: "badges" }, ...[...i.sources].map((s) => h("span", { className: `badge b-${s}`, textContent: SOURCE_LABEL[s] })))),
          h("td", { className: "num", textContent: i.bing === null ? "—" : fmtInt.format(i.bing) }),
        );
      }),
    );
    if (!list.length) tbody.append(h("tr", {}, h("td", { colSpan: 4, className: "muted center pad", textContent: "No ideas match this filter." })));
    $("ideasCount").textContent = list.length === ideas.size ? `${ideas.size} ideas` : `${list.length} of ${ideas.size} ideas`;
    markSorted(table, "isort", sort.key, sort.dir);
    updateSelection(list);
  }

  tbody.addEventListener("change", (e) => {
    const box = e.target as HTMLInputElement;
    const id = box.dataset.id;
    if (!id) return;
    if (box.checked) selected.add(id);
    else selected.delete(id);
    updateSelection();
  });

  all.addEventListener("change", () => {
    for (const i of visible()) {
      const id = i.keyword.toLowerCase();
      if (all.checked) selected.add(id);
      else selected.delete(id);
    }
    render();
  });

  filter.addEventListener("input", render);

  makeSortable(table, "isort", (k) => {
    const key = k as SortKey;
    sort = sort.key === key ? { key, dir: sort.dir === 1 ? -1 : 1 } : { key, dir: key === "keyword" ? 1 : -1 };
    render();
  });

  sendBtn.addEventListener("click", () => {
    const keywords = [...ideas.values()].filter((i) => selected.has(i.keyword.toLowerCase())).map((i) => i.keyword).slice(0, MAX_SEND);
    if (keywords.length) ctx.sendToVolumes(keywords, lastCountry);
  });

  $("ideasCopy").addEventListener("click", async () => {
    const list = visible().filter((i) => !selected.size || selected.has(i.keyword.toLowerCase()));
    try {
      await navigator.clipboard.writeText(list.map((i) => i.keyword).join("\n"));
      ctx.setStatus(`Copied ${list.length} ideas.`, "ok");
    } catch {
      ctx.setStatus("Your browser blocked copying. Use Export CSV instead.", "error");
    }
  });

  $("ideasExport").addEventListener("click", () =>
    downloadCsv(
      "keyword-ideas",
      ["idea", "sources", "source_count", "bing_impressions", "note"],
      visible().map((i) => [i.keyword, [...i.sources].map((s) => SOURCE_LABEL[s]).join("; "), i.sources.size, i.bing, i.note]),
    ),
  );

  async function run(seeds: string[], country: string): Promise<void> {
    const enabled = new Set(
      [...document.querySelectorAll<HTMLInputElement>('input[name="ideaSource"]:checked')].map((b) => b.value as SourceId),
    );
    if (!enabled.size) {
      ctx.setStatus("Tick at least one source.", "error");
      return;
    }
    const mode = $<HTMLSelectElement>("ideaExpand").value as Expansion;
    seeds = seeds.slice(0, 3);
    lastCountry = country;
    ideas.clear();
    selected.clear();

    const engines = (["google", "youtube", "duckduckgo"] as Engine[]).filter((e) => enabled.has(e));
    const jobs = engines.flatMap((engine) => seeds.flatMap((seed) => expandQueries(seed, mode).map((q) => ({ engine, q }))));
    const problems: string[] = [];
    const failedEngines = new Set<Engine>();
    let done = 0;

    ctx.setBusy(true);
    try {
      const tasks: Promise<unknown>[] = [];

      if (jobs.length) {
        tasks.push(
          mapLimit(jobs, 4, async ({ engine, q }) => {
            if (failedEngines.has(engine)) return;
            try {
              for (const s of await getSuggestions(engine, q, country)) add(s, engine);
            } catch (err) {
              if (!failedEngines.has(engine)) {
                failedEngines.add(engine);
                const status = err instanceof SuggestError ? err.status : 0;
                problems.push(status === 429 ? `${ENGINE_LABEL[engine]} is rate-limiting requests` : `${ENGINE_LABEL[engine]}: ${(err as Error).message}`);
              }
            } finally {
              done++;
              ctx.setStatus(`Collecting ideas… ${done} of ${jobs.length} autocomplete requests`);
              if (done % 6 === 0) render();
            }
          }),
        );
      }

      if (enabled.has("datamuse")) {
        // Datamuse swaps words without context ("headless" -> "decapitated"), so each
        // variant is only kept if Google autocomplete shows people actually search it.
        tasks.push(
          (async () => {
            const variants = (await Promise.all(seeds.map((s) => synonymVariants(s, 8)))).flat();
            let unchecked = 0;
            await mapLimit(variants, 4, async (v) => {
              let suggestions: string[] | null = null;
              try {
                suggestions = await getSuggestions("google", v.keyword, country);
              } catch {
                unchecked++;
              }
              if (suggestions === null) return;
              const lower = v.keyword.toLowerCase();
              const searched = suggestions.some((s) => s.toLowerCase() === lower || s.toLowerCase().startsWith(`${lower} `));
              if (searched) add(v.keyword, "datamuse", { note: v.note });
            });
            if (unchecked === variants.length && variants.length) {
              problems.push("Synonym swaps skipped (couldn't check them against autocomplete)");
            }
          })().catch((err) => problems.push(`Datamuse: ${(err as Error).message}`)),
        );
      }

      if (enabled.has("bing")) {
        const key = ctx.getBingKey();
        if (!key) problems.push("Bing related keywords skipped (no Bing key saved)");
        else {
          tasks.push(
            Promise.all(seeds.map((s) => getRelatedKeywords(s, country, key)))
              .then((lists) => lists.flat().forEach((r) => add(r.keyword, "bing", { bing: r.impressions })))
              .catch((err) => problems.push(`Bing: ${explainBingError(err)}`)),
          );
        }
      }

      await Promise.all(tasks);
    } finally {
      ctx.setBusy(false);
    }

    // The seeds themselves aren't ideas.
    for (const s of seeds) ideas.delete(s.toLowerCase());
    render();

    const found = `Found ${fmtInt.format(ideas.size)} ideas.`;
    const notes = problems.map((p) => p.replace(/\.+$/, "")).join(". ");
    ctx.setStatus(problems.length ? `${found} ${notes}.` : found, problems.length && !ideas.size ? "error" : "ok");
  }

  return { run, refresh: () => updateSelection() };
}
