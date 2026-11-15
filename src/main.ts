import "./styles.css";
import { ApiError, explainError, lookupKeyword, requestCode, verifyCode, type KeywordResult } from "./api";
import { explainBingError, getKeywordStats, type BingWeek } from "./bing";
import { COUNTRIES, countryName } from "./countries";
import { bingKeyStore, keyStore, loadJSON, saveJSON, type KeyStore } from "./storage";
import { createIdeasTab } from "./tabs/ideas";
import { createMySiteTab } from "./tabs/mysite";
import { createQuestionsTab } from "./tabs/questions";
import { createTrendsTab } from "./tabs/trends";
import { $, downloadCsv, fmtDate, fmtInt, fmtMoney, h, makeSortable, markSorted, type TabContext } from "./ui";

// ---------- State ----------

type Source = "seodata" | "bing";

/** A seodata.dev research-list row. */
interface Row {
  id: string;
  keyword: string;
  country: string;
  volume: number;
  cpc: number;
  /** Only present once the keyword itself has been looked up. */
  competition: number | null;
  /** How closely a related keyword matches the keyword it was found from. */
  overlap: number | null;
  source: "seed" | "similar";
  parents: string[];
  expanded: boolean;
  cachedAt?: string;
}

/** A Bing Webmaster Tools GetKeywordStats row. */
interface BingRow {
  id: string;
  keyword: string;
  country: string;
  language: string;
  weeks: BingWeek[];
  fetchedAt: string;
}

type SortKey = "keyword" | "volume" | "cpc" | "competition" | "source";
type BingSortKey = "keyword" | "avg" | "broadAvg" | "last" | "change";
type View = "all" | "seed" | "similar";

const ROWS_KEY = "kx.rows";
const BING_ROWS_KEY = "kx.bingRows";
const COUNTRY_KEY = "kx.country";
const SOURCE_KEY = "kx.source";
const MAX_BATCH = 10;

const rows = new Map<string, Row>(loadJSON<Row[]>(ROWS_KEY, []).map((r) => [r.id, r]));
const bingRows = new Map<string, BingRow>(loadJSON<BingRow[]>(BING_ROWS_KEY, []).map((r) => [r.id, r]));
let source: Source = loadJSON<Source>(SOURCE_KEY, "seodata") === "bing" ? "bing" : "seodata";
let lastSeeds: string[] = [];
let sort: { key: SortKey; dir: 1 | -1 } = { key: "volume", dir: -1 };
let bingSort: { key: BingSortKey; dir: 1 | -1 } = { key: "avg", dir: -1 };
let view: View = "all";
let busy = false;
let lookupsThisSession = 0;
let apiKey = keyStore.load().key;
let bingKey = bingKeyStore.load().key;

const rowId = (keyword: string, country: string) => `${country}:${keyword.trim().toLowerCase()}`;
const persist = () => saveJSON(ROWS_KEY, [...rows.values()]);
const persistBing = () => saveJSON(BING_ROWS_KEY, [...bingRows.values()]);

// ---------- Helpers ----------

function compLevel(c: number): { label: string; cls: string } {
  if (c < 0.34) return { label: "Low", cls: "low" };
  if (c < 0.67) return { label: "Medium", cls: "med" };
  return { label: "High", cls: "high" };
}

function maskKey(k: string): string {
  return k.length <= 12 ? "••••" : `${k.slice(0, 6)}…${k.slice(-4)}`;
}

// ---------- Studio View Mode & Resizer ----------

const studioEl = $("keyword-research-studio");
const panelInput = $("panel-input");
const splitResizer = $("split-resizer");

type LayoutView = "split" | "input" | "output";
let layoutView: LayoutView = "split";

function setLayoutView(v: LayoutView): void {
  layoutView = v;
  studioEl.dataset.view = v;
  document.querySelectorAll<HTMLButtonElement>(".segmented-control .segment-btn").forEach((btn) => {
    const active = btn.dataset.view === v;
    btn.classList.toggle("active", active);
    btn.setAttribute("aria-pressed", String(active));
  });
}

document.querySelectorAll<HTMLButtonElement>(".segmented-control .segment-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    if (btn.dataset.view) setLayoutView(btn.dataset.view as LayoutView);
  });
});

// Draggable split resizer
(() => {
  let dragging = false;
  const setWidth = (pct: number) => {
    const clamped = Math.max(26, Math.min(68, pct));
    panelInput.style.width = `${clamped}%`;
    splitResizer.setAttribute("aria-valuenow", String(Math.round(clamped)));
  };

  splitResizer.addEventListener("pointerdown", (e) => {
    if (layoutView !== "split") return;
    dragging = true;
    splitResizer.classList.add("is-resizing");
    splitResizer.setPointerCapture(e.pointerId);
  });

  splitResizer.addEventListener("pointermove", (e) => {
    if (!dragging) return;
    const rect = $("workspace").getBoundingClientRect();
    if (rect.width > 0) {
      setWidth(((e.clientX - rect.left) / rect.width) * 100);
    }
  });

  const stopDrag = () => {
    dragging = false;
    splitResizer.classList.remove("is-resizing");
  };
  splitResizer.addEventListener("pointerup", stopDrag);
  splitResizer.addEventListener("pointercancel", stopDrag);

  splitResizer.addEventListener("keydown", (e) => {
    const cur = Number(splitResizer.getAttribute("aria-valuenow")) || 42;
    if (e.key === "ArrowLeft") {
      e.preventDefault();
      setWidth(cur - 2);
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      setWidth(cur + 2);
    }
  });
})();

// ---------- API key panel ----------

const keyPill = $<HTMLButtonElement>("keyPill");
const keyPanel = $("keyPanel");

function updateHeaderMetrics(): void {
  const tabLabels: Record<Tab, string> = {
    volumes: "Volumes",
    ideas: "Ideas",
    trends: "Trends",
    questions: "Questions",
    mysite: "My Site",
  };
  const metricTab = document.getElementById("metric-tab");
  const metricSource = document.getElementById("metric-source");
  const metricCount = document.getElementById("metric-count");
  const modeTag = document.getElementById("active-mode-tag");

  if (metricTab) metricTab.textContent = tabLabels[tab];
  if (modeTag) modeTag.textContent = tabLabels[tab];
  if (metricSource) {
    metricSource.textContent =
      tab === "volumes"
        ? source === "bing"
          ? "Bing Webmaster"
          : "seodata.dev"
        : tab === "ideas"
          ? "Autocomplete + Bing"
          : tab === "trends"
            ? "Wikimedia"
            : tab === "questions"
              ? "SE + Hacker News"
              : "Bing Webmaster";
  }
  if (metricCount) {
    const count = tab === "volumes" && source === "bing" ? bingRows.size : rows.size;
    metricCount.textContent = `${fmtInt.format(count)} keywords`;
  }
}

function renderKeyPill(): void {
  // The pill and explicit banner show the live status of both API keys.
  const showBing = tab === "mysite" || (tab === "volumes" && source === "bing");
  const has = showBing ? !!bingKey : !!apiKey;
  keyPill.classList.toggle("has-key", has);
  $("keyPillText").textContent =
    showBing
      ? bingKey
        ? `Bing key · ${maskKey(bingKey)}`
        : "Bing API Key Required"
      : apiKey
        ? `seodata key · ${maskKey(apiKey)}`
        : "No API key · 20/day limit";

  // Explicit banner status indicators
  const seodataDot = document.getElementById("seodataStatusDot");
  const bingDot = document.getElementById("bingStatusDot");
  const bannerBadge = document.getElementById("apiBannerBadge");
  const seodataBadge = document.getElementById("seodataKeyBadge");
  const bingBadge = document.getElementById("bingKeyBadge");
  const banner = document.getElementById("apiExplicitBanner");

  if (seodataDot) seodataDot.className = `req-dot ${apiKey ? "ok" : "warn"}`;
  if (bingDot) bingDot.className = `req-dot ${bingKey ? "ok" : "req"}`;

  if (seodataBadge) {
    seodataBadge.textContent = apiKey ? `Saved (${maskKey(apiKey)})` : "20/day anon limit";
    seodataBadge.className = `key-badge ${apiKey ? "ok" : ""}`;
  }
  if (bingBadge) {
    bingBadge.textContent = bingKey ? `Saved (${maskKey(bingKey)})` : "Required for Bing";
    bingBadge.className = `key-badge ${bingKey ? "ok" : "req"}`;
  }

  if (bannerBadge && banner) {
    if (apiKey && bingKey) {
      bannerBadge.textContent = "All Keys Active";
      bannerBadge.className = "api-banner-badge ok";
      banner.classList.add("all-configured");
    } else if (apiKey || bingKey) {
      bannerBadge.textContent = "1 of 2 Keys Set";
      bannerBadge.className = "api-banner-badge partial";
      banner.classList.remove("all-configured");
    } else {
      bannerBadge.textContent = "Keys Needed";
      bannerBadge.className = "api-banner-badge";
      banner.classList.remove("all-configured");
    }
  }
  updateHeaderMetrics();
}

function setPanelOpen(open: boolean, focusId?: string): void {
  if (layoutView === "output") setLayoutView("split");
  keyPanel.hidden = !open;
  keyPill.setAttribute("aria-expanded", String(open));
  if (open) {
    const target = $(focusId ?? (source === "bing" || tab === "mysite" ? "bingKeyInput" : "keyInput"));
    target.scrollIntoView({ behavior: "smooth", block: "center" });
    target.focus();
  }
}

keyPill.addEventListener("click", () => setPanelOpen(keyPanel.hidden ? true : true));
document.getElementById("btn-focus-keys")?.addEventListener("click", () => setPanelOpen(true));

/** Wires up one key card (input, show/hide, remember, save, remove). */
function setupKeyCard(opts: {
  prefix: "key" | "bingKey";
  store: KeyStore;
  get: () => string | null;
  set: (k: string | null) => void;
  hint: (key: string | null, remembered: boolean) => { text: string; warn?: boolean };
  label: string;
}): () => void {
  const input = $<HTMLInputElement>(`${opts.prefix}Input`);
  const remember = $<HTMLInputElement>(`${opts.prefix}Remember`);
  const hintEl = $(`${opts.prefix}Hint`);

  const renderCard = () => {
    const { remembered } = opts.store.load();
    input.value = opts.get() ?? "";
    remember.checked = remembered;
    const { text, warn } = opts.hint(opts.get(), remembered);
    hintEl.className = warn ? "hint warn" : "hint";
    hintEl.textContent = text;
    renderKeyPill();
  };

  $(`${opts.prefix}Toggle`).addEventListener("click", (e) => {
    const btn = e.currentTarget as HTMLButtonElement;
    const show = input.type === "password";
    input.type = show ? "text" : "password";
    btn.textContent = show ? "Hide" : "Show";
    btn.setAttribute("aria-label", show ? "Hide key" : "Show key");
  });

  $<HTMLFormElement>(`${opts.prefix}Form`).addEventListener("submit", (e) => {
    e.preventDefault();
    const value = input.value.trim();
    if (value) opts.store.save(value, remember.checked);
    else opts.store.clear();
    opts.set(value || null);
    renderCard();
    setStatus(value ? `${opts.label} saved.` : `${opts.label} removed.`, "ok");
  });

  $(`${opts.prefix}Clear`).addEventListener("click", () => {
    opts.store.clear();
    opts.set(null);
    renderCard();
    setStatus(`${opts.label} removed.`, "ok");
  });

  return renderCard;
}

const renderSeodataKey = setupKeyCard({
  prefix: "key",
  store: keyStore,
  get: () => apiKey,
  set: (k) => (apiKey = k),
  label: "seodata.dev key",
  hint: (key, remembered) => {
    if (!key) return { text: "No key saved. You're using the anonymous allowance of 20 lookups a day." };
    if (!key.startsWith("sd_")) {
      return {
        warn: true,
        text: "This doesn't look like a seodata.dev key (they start with sd_live_). seodata.dev doesn't reject unknown keys; it quietly falls back to the anonymous limit.",
      };
    }
    return {
      text: remembered
        ? "Saved on this device. Lookups use your key's allowance."
        : "Saved for this tab only. Tick “Remember” to keep it after you close the tab.",
    };
  },
});

const renderBingKey = setupKeyCard({
  prefix: "bingKey",
  store: bingKeyStore,
  get: () => bingKey,
  set: (k) => (bingKey = k),
  label: "Bing key",
  hint: (key, remembered) =>
    !key
      ? { text: "No key saved. Bing lookups require a Bing Webmaster Tools API key." }
      : {
          text: remembered
            ? "Saved on this device."
            : "Saved for this tab only. Tick “Remember” to keep it after you close the tab.",
        },
});

// Free seodata.dev key sign-up: email -> 6-digit code -> key.
const signupStep1 = $("signupStep1");
const signupStep2 = $("signupStep2");
const signupEmail = $<HTMLInputElement>("signupEmail");
const signupCode = $<HTMLInputElement>("signupCode");
const signupMsg = $("signupMsg");

function setSignupStep(step: 1 | 2): void {
  signupStep1.hidden = step !== 1;
  signupStep2.hidden = step !== 2;
  signupEmail.required = step === 1;
  signupCode.required = step === 2;
  (step === 1 ? signupEmail : signupCode).focus();
}

$("signupBack").addEventListener("click", () => {
  signupMsg.textContent = "";
  setSignupStep(1);
});

$<HTMLFormElement>("signupForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const form = e.currentTarget as HTMLFormElement;
  const buttons = form.querySelectorAll("button");
  buttons.forEach((b) => (b.disabled = true));
  signupMsg.className = "hint";
  try {
    if (!signupStep1.hidden) {
      signupMsg.textContent = "Sending code…";
      await requestCode(signupEmail.value.trim());
      signupMsg.textContent = `Code sent to ${signupEmail.value.trim()}. It can take a minute to arrive.`;
      setSignupStep(2);
    } else {
      const code = signupCode.value.trim();
      if (!/^\d{6}$/.test(code)) throw new Error("The code is 6 digits.");
      signupMsg.textContent = "Checking code…";
      const key = await verifyCode(signupEmail.value.trim(), code);
      keyStore.save(key, $<HTMLInputElement>("keyRemember").checked);
      apiKey = key;
      renderSeodataKey();
      signupMsg.className = "hint ok";
      signupMsg.textContent = "Done. Your key has been saved and will be used for lookups.";
      signupCode.value = "";
      setSignupStep(1);
    }
  } catch (err) {
    signupMsg.className = "hint warn";
    signupMsg.textContent = explainError(err, !!apiKey);
  } finally {
    buttons.forEach((b) => (b.disabled = false));
  }
});

// ---------- Search ----------

const searchForm = $<HTMLFormElement>("searchForm");
const qInput = $<HTMLInputElement>("q");
const countrySelect = $<HTMLSelectElement>("country");
const searchBtn = $<HTMLButtonElement>("searchBtn");
const statusEl = $("status");

for (const c of COUNTRIES) countrySelect.append(h("option", { value: c.code, textContent: c.name }));
countrySelect.value = loadJSON<string>(COUNTRY_KEY, "us");
countrySelect.addEventListener("change", () => saveJSON(COUNTRY_KEY, countrySelect.value));

// Sample preset selector
const samplesSelect = document.getElementById("samples-select") as HTMLSelectElement | null;
samplesSelect?.addEventListener("change", () => {
  if (!samplesSelect.value) return;
  qInput.value = samplesSelect.value;
  samplesSelect.value = "";
  qInput.focus();
});

function setStatus(msg: string, kind: "info" | "ok" | "error" = "info"): void {
  statusEl.textContent = msg;
  statusEl.className = `status ${msg ? kind : ""}`;
  const leftFooter = document.getElementById("left-footer-status");
  if (leftFooter) leftFooter.textContent = busy ? "Running…" : kind === "error" ? "Attention" : "Ready";
}

function setBusy(b: boolean): void {
  busy = b;
  searchBtn.disabled = b;
  const span = searchBtn.querySelector("span");
  if (span) span.textContent = b ? "Searching…" : "Search Keywords";
  else searchBtn.textContent = b ? "Searching…" : "Search Keywords";
  document
    .querySelectorAll<HTMLButtonElement>("button[data-expand], #sourceSeg button, #siteLoad, #siteQueries")
    .forEach((btn) => (btn.disabled = b));
  if (!b) $<HTMLButtonElement>("siteQueries").disabled = !$<HTMLSelectElement>("siteSelect").value;
  const leftFooter = document.getElementById("left-footer-status");
  if (leftFooter) leftFooter.textContent = b ? "Running…" : "Ready";
  ideasTab?.refresh();
  mySiteTab?.refresh();
}

// ---------- Tabs ----------

type Tab = "volumes" | "ideas" | "trends" | "questions" | "mysite";
const TAB_KEY = "kx.tab";
const TABS: Tab[] = ["volumes", "ideas", "trends", "questions", "mysite"];
let tab: Tab = TABS.includes(loadJSON<Tab>(TAB_KEY, "volumes")) ? loadJSON<Tab>(TAB_KEY, "volumes") : "volumes";

const TAB_COPY: Record<Exclude<Tab, "volumes">, { sub: string; hint: string; placeholder: string }> = {
  ideas: {
    sub: "Long-tail keyword ideas from Google, YouTube and DuckDuckGo autocomplete, synonym swaps and Bing.",
    hint: "Enter up to 3 seed keywords, separated by commas. Free; no lookups used.",
    placeholder: "e.g. headless cms",
  },
  trends: {
    sub: "Three years of interest in a topic, from Wikipedia pageviews. Spot growth, decline and seasonality.",
    hint: "Enter a topic. The country picks which Wikipedia language to use.",
    placeholder: "e.g. headless cms, sourdough, solar panels",
  },
  questions: {
    sub: "Real questions and discussions people post about a topic, from Stack Exchange and Hacker News.",
    hint: "Enter a topic. Great for FAQ sections and content ideas.",
    placeholder: "e.g. headless cms",
  },
  mysite: {
    sub: "The Bing searches your own site appears for, with clicks and position, from Bing Webmaster Tools.",
    hint: "",
    placeholder: "",
  },
};

function renderHeroCopy(): void {
  if (tab === "volumes") {
    $("heroSub").textContent =
      source === "bing"
        ? "Weekly Bing search impressions for any keyword, from Bing Webmaster Tools (requires Bing API key)."
        : "Search volume, cost per click, ad competition and related keywords for 50+ countries.";
    $("searchHint").textContent =
      source === "bing"
        ? "Separate up to 10 keywords with commas. Requires your Bing Webmaster Tools API key."
        : "Separate up to 10 keywords with commas. Each one uses one lookup.";
    qInput.placeholder = "e.g. headless cms, static site generator";
  } else {
    const c = TAB_COPY[tab];
    $("heroSub").textContent = c.sub;
    $("searchHint").textContent = c.hint;
    qInput.placeholder = c.placeholder;
  }
}

function setTab(next: Tab): void {
  tab = next;
  saveJSON(TAB_KEY, tab);
  document.querySelectorAll<HTMLButtonElement>("#tabs button").forEach((b) => {
    const on = b.dataset.tab === tab;
    b.classList.toggle("on", on);
    b.setAttribute("aria-selected", String(on));
  });
  document.querySelectorAll<HTMLElement>("[data-panel]").forEach((p) => (p.hidden = p.dataset.panel !== tab));
  const sourceWrap = document.getElementById("sourceSegWrap");
  if (sourceWrap) sourceWrap.hidden = tab !== "volumes";
  $("sourceSeg").hidden = tab !== "volumes";
  const ideasOpts = document.getElementById("ideasOptionsCard");
  if (ideasOpts) ideasOpts.hidden = tab !== "ideas";
  const qOpts = document.getElementById("questionsOptionsCard");
  if (qOpts) qOpts.hidden = tab !== "questions";
  const siteOpts = document.getElementById("mysiteOptionsCard");
  if (siteOpts) siteOpts.hidden = tab !== "mysite";

  searchForm.hidden = tab === "mysite";
  $("searchHint").hidden = tab === "mysite";
  qInput.required = tab !== "mysite";
  setStatus("");
  renderHeroCopy();
  renderKeyPill();
}

document.querySelectorAll<HTMLButtonElement>("#tabs button").forEach((b) =>
  b.addEventListener("click", () => setTab(b.dataset.tab as Tab)),
);

function setSource(next: Source): void {
  source = next;
  saveJSON(SOURCE_KEY, source);
  document.querySelectorAll<HTMLButtonElement>("#sourceSeg button").forEach((b) => {
    const on = b.dataset.source === source;
    b.classList.toggle("on", on);
    b.setAttribute("aria-checked", String(on));
  });
  renderHeroCopy();
  setStatus("");
  renderKeyPill();
  render();
}

document.querySelectorAll<HTMLButtonElement>("#sourceSeg button").forEach((b) =>
  b.addEventListener("click", () => setSource(b.dataset.source as Source)),
);

/** Folds one seodata.dev result into the research list. */
function ingest(result: KeywordResult, country: string, asSeed: boolean): void {
  const id = rowId(result.keyword, country);
  const existing = rows.get(id);
  rows.set(id, {
    id,
    keyword: result.keyword,
    country,
    volume: result.volume,
    cpc: result.cpc,
    competition: result.competition,
    overlap: existing?.overlap ?? null,
    source: asSeed || existing?.source === "seed" ? "seed" : "similar",
    parents: existing?.parents ?? [],
    expanded: true,
    cachedAt: result.cached_at,
  });

  for (const s of result.similar ?? []) {
    const sid = rowId(s.keyword, country);
    const prev = rows.get(sid);
    if (prev) {
      if (prev.source === "similar" && !prev.parents.includes(result.keyword)) prev.parents.push(result.keyword);
      continue;
    }
    rows.set(sid, {
      id: sid,
      keyword: s.keyword,
      country,
      volume: s.volume,
      cpc: s.cpc,
      competition: null,
      overlap: s.overlap,
      source: "similar",
      parents: [result.keyword],
      expanded: false,
    });
  }
}

async function runLookups(keywords: string[], country: string, asSeed: boolean): Promise<void> {
  if (busy) return;
  setBusy(true);
  const done: string[] = [];
  const noData: string[] = [];
  let failure: string | null = null;
  try {
    for (const [i, kw] of keywords.entries()) {
      setStatus(keywords.length > 1 ? `Looking up “${kw}” (${i + 1} of ${keywords.length})…` : `Looking up “${kw}”…`);
      try {
        const result = await lookupKeyword(kw, country, apiKey);
        lookupsThisSession++;
        ingest(result, country, asSeed);
        done.push(result.keyword);
        persist();
        render();
      } catch (err) {
        if (err instanceof ApiError && err.code === "no_data") {
          lookupsThisSession++;
          noData.push(kw);
          continue;
        }
        failure = explainError(err, !!apiKey);
        break; // Limits apply to every remaining keyword too, so stop here.
      }
    }
  } finally {
    setBusy(false);
  }

  if (asSeed && done.length) lastSeeds = done.map((k) => rowId(k, country));
  render();

  const missing = noData.length
    ? ` seodata.dev has no data for ${noData.map((k) => `“${k}”`).join(", ")} yet (brand-new keywords can take a moment; try again shortly).`
    : "";
  if (failure) {
    const skipped = keywords.length - done.length - noData.length;
    setStatus(`${skipped > 1 ? `${failure} ${skipped} keywords weren't looked up.` : failure}${missing}`, "error");
  } else {
    setStatus(`${lookupsThisSession} lookup${lookupsThisSession === 1 ? "" : "s"} used this session.${missing}`, noData.length && !done.length ? "error" : "ok");
  }
}

async function runBingLookups(keywords: string[], country: string): Promise<void> {
  if (busy) return;
  if (!bingKey) {
    setPanelOpen(true, "bingKeyInput");
    setStatus("Bing API Key Required: Enter your Bing Webmaster Tools API key in the left panel first.", "error");
    return;
  }
  setBusy(true);
  const empty: string[] = [];
  let done = 0;
  let failure: string | null = null;
  try {
    for (const [i, kw] of keywords.entries()) {
      setStatus(keywords.length > 1 ? `Asking Bing about “${kw}” (${i + 1} of ${keywords.length})…` : `Asking Bing about “${kw}”…`);
      try {
        const { weeks, language } = await getKeywordStats(kw, country, bingKey);
        const id = rowId(kw, country);
        bingRows.set(id, { id, keyword: kw, country, language, weeks, fetchedAt: new Date().toISOString() });
        if (!weeks.length) empty.push(kw);
        done++;
        persistBing();
        render();
      } catch (err) {
        failure = explainBingError(err);
        break;
      }
    }
  } finally {
    setBusy(false);
  }
  render();

  if (failure) {
    const skipped = keywords.length - done;
    setStatus(skipped > 1 ? `${failure} ${skipped} keywords weren't looked up.` : failure, "error");
  } else if (empty.length) {
    setStatus(`Bing has no impression data for ${empty.map((k) => `“${k}”`).join(", ")} in ${countryName(country)}.`, "info");
  } else {
    setStatus(`Got Bing data for ${done} keyword${done === 1 ? "" : "s"}.`, "ok");
  }
}

function parseKeywords(raw: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of raw.split(/[,\n]/)) {
    const kw = part.trim().replace(/\s+/g, " ");
    if (kw && !seen.has(kw.toLowerCase())) {
      seen.add(kw.toLowerCase());
      out.push(kw);
    }
  }
  return out;
}

searchForm.addEventListener("submit", (e) => {
  e.preventDefault();
  if (busy) return;
  const keywords = parseKeywords(qInput.value);
  if (!keywords.length) return;
  const country = countrySelect.value;
  if (tab === "ideas") return void ideasTab.run(keywords, country);
  if (tab === "trends") return void trendsTab.run(keywords, country);
  if (tab === "questions") return void questionsTab.run(keywords);
  if (keywords.length > MAX_BATCH) {
    setStatus(`That's ${keywords.length} keywords. Search up to ${MAX_BATCH} at a time.`, "error");
    return;
  }
  if (source === "bing") void runBingLookups(keywords, countrySelect.value);
  else void runLookups(keywords, countrySelect.value, true);
});

// ---------- seodata.dev results ----------

const resultsSection = $("resultsSection");
const emptySection = $("empty");
const tbody = $("tbody");
const filterInput = $<HTMLInputElement>("filter");
const minVolumeInput = $<HTMLInputElement>("minVolume");

function visibleRows(): Row[] {
  const q = filterInput.value.trim().toLowerCase();
  const minVol = Number(minVolumeInput.value) || 0;
  const list = [...rows.values()].filter(
    (r) =>
      (view === "all" || r.source === view) &&
      r.volume >= minVol &&
      (!q || r.keyword.toLowerCase().includes(q)),
  );
  const { key, dir } = sort;
  list.sort((a, b) => {
    let cmp: number;
    switch (key) {
      case "keyword":
        cmp = a.keyword.localeCompare(b.keyword);
        break;
      case "source":
        cmp = (a.source === "seed" ? 0 : 1) - (b.source === "seed" ? 0 : 1);
        break;
      case "competition":
        // Unknown competition always sinks to the bottom.
        if (a.competition === null || b.competition === null) {
          return (a.competition === null ? 1 : 0) - (b.competition === null ? 1 : 0);
        }
        cmp = a.competition - b.competition;
        break;
      default:
        cmp = a[key] - b[key];
    }
    return cmp * dir || b.volume - a.volume;
  });
  return list;
}

function renderSummary(): void {
  const el = $("summary");
  el.replaceChildren();
  const seeds = lastSeeds.map((id) => rows.get(id)).filter((r): r is Row => !!r);
  for (const r of seeds) {
    const comp = r.competition === null ? null : compLevel(r.competition);
    el.append(
      h(
        "article",
        { className: "stat-card" },
        h("div", { className: "stat-kw", textContent: r.keyword, title: r.keyword }),
        h("div", { className: "stat-country muted small", textContent: countryName(r.country) }),
        h(
          "dl",
          { className: "stat-grid" },
          h("div", {}, h("dt", { textContent: "Monthly searches" }), h("dd", { textContent: fmtInt.format(r.volume) })),
          h("div", {}, h("dt", { textContent: "CPC" }), h("dd", { textContent: fmtMoney.format(r.cpc) })),
          h(
            "div",
            {},
            h("dt", { textContent: "Competition" }),
            h("dd", { className: comp?.cls ?? "", textContent: comp ? `${comp.label} · ${r.competition!.toFixed(2)}` : "—" }),
          ),
        ),
      ),
    );
  }
  el.hidden = seeds.length === 0;
}

function sourceCell(r: Row): HTMLElement {
  if (r.source === "seed") return h("span", { className: "tag seed", textContent: "Your search" });
  const [first, ...rest] = r.parents;
  return h(
    "span",
    { className: "from", title: r.parents.join(", ") },
    first ?? "",
    rest.length ? h("span", { className: "muted", textContent: ` +${rest.length}` }) : null,
  );
}

function competitionCell(r: Row): HTMLElement {
  if (r.competition === null) {
    return h("span", { className: "muted", textContent: "—", title: "Look this keyword up to get its competition" });
  }
  const { label, cls } = compLevel(r.competition);
  const bar = h("span", { className: `bar ${cls}` }, h("span", {}));
  (bar.firstElementChild as HTMLElement).style.width = `${Math.max(4, Math.round(r.competition * 100))}%`;
  return h("span", { className: "comp", title: r.competition.toFixed(2) }, bar, h("span", { textContent: label }));
}

function countryTag(country: string, show: boolean): HTMLElement | null {
  return show ? h("span", { className: "cc", textContent: country.toUpperCase(), title: countryName(country) }) : null;
}

function removeButton(id: string, keyword: string): HTMLButtonElement {
  return h("button", {
    type: "button",
    className: "icon-btn",
    textContent: "×",
    title: "Remove from list",
    ariaLabel: `Remove ${keyword}`,
    dataset: { remove: id },
  });
}

function renderTable(): void {
  const list = visibleRows();
  const multiCountry = new Set([...rows.values()].map((r) => r.country)).size > 1;

  tbody.replaceChildren(
    ...list.map((r) =>
      h(
        "tr",
        { className: r.source === "seed" ? "is-seed" : "" },
        h("td", { className: "col-kw" }, h("span", { className: "kw", textContent: r.keyword }), countryTag(r.country, multiCountry)),
        h("td", { className: "num", textContent: fmtInt.format(r.volume) }),
        h("td", { className: "num", textContent: fmtMoney.format(r.cpc) }),
        h("td", { className: "col-comp" }, competitionCell(r)),
        h("td", { className: "col-src" }, sourceCell(r)),
        h(
          "td",
          { className: "col-act" },
          r.expanded
            ? null
            : h("button", {
                type: "button",
                className: "btn btn-xs",
                textContent: "Look up",
                title: "Get competition and more related keywords (uses 1 lookup)",
                disabled: busy,
                dataset: { expand: r.id },
              }),
          removeButton(r.id, r.keyword),
        ),
      ),
    ),
  );

  if (!list.length) {
    tbody.append(h("tr", {}, h("td", { colSpan: 6, className: "muted center pad", textContent: "No keywords match these filters." })));
  }

  const total = rows.size;
  $("rowCount").textContent = list.length === total ? `${fmtInt.format(total)} keywords` : `${list.length} of ${total} keywords`;

  markSorted(resultsSection, "sort", sort.key, sort.dir);
}

tbody.addEventListener("click", (e) => {
  const btn = (e.target as HTMLElement).closest("button");
  if (!btn) return;
  const { expand, remove } = btn.dataset;
  if (expand) {
    const r = rows.get(expand);
    if (r) void runLookups([r.keyword], r.country, false);
  } else if (remove) {
    rows.delete(remove);
    lastSeeds = lastSeeds.filter((id) => id !== remove);
    persist();
    render();
  }
});

document.querySelectorAll<HTMLButtonElement>("#resultsSection .seg button").forEach((btn) =>
  btn.addEventListener("click", () => {
    view = btn.dataset.view as View;
    document.querySelectorAll("#resultsSection .seg button").forEach((b) => b.classList.toggle("on", b === btn));
    renderTable();
  }),
);

filterInput.addEventListener("input", renderTable);
minVolumeInput.addEventListener("input", renderTable);

$("clearBtn").addEventListener("click", () => {
  if (!confirm(`Remove all ${rows.size} keywords from your list?`)) return;
  rows.clear();
  lastSeeds = [];
  persist();
  render();
  setStatus("");
});

// ---------- Bing results ----------

const bingSection = $("bingSection");
const bingTbody = $("bingTbody");
const bingFilter = $<HTMLInputElement>("bingFilter");

interface BingStats {
  avg: number | null;
  broadAvg: number | null;
  last: number | null;
  /** Last 4 weeks vs the 4 before, as a fraction (0.12 = +12%). */
  change: number | null;
}

function bingStats(r: BingRow): BingStats {
  const w = r.weeks;
  if (!w.length) return { avg: null, broadAvg: null, last: null, change: null };
  const sum = (xs: BingWeek[], f: (x: BingWeek) => number) => xs.reduce((s, x) => s + f(x), 0);
  const recent = w.slice(-4);
  const prior = w.slice(-8, -4);
  const priorSum = sum(prior, (x) => x.impressions);
  return {
    avg: sum(w, (x) => x.impressions) / w.length,
    broadAvg: sum(w, (x) => x.broadImpressions) / w.length,
    last: w[w.length - 1].impressions,
    change: prior.length === 4 && priorSum > 0 ? sum(recent, (x) => x.impressions) / priorSum - 1 : null,
  };
}

const SVG = "http://www.w3.org/2000/svg";

function sparkline(weeks: BingWeek[]): Element {
  if (weeks.length < 2) return h("span", { className: "muted", textContent: "—" });
  const W = 120;
  const H = 28;
  const vals = weeks.map((x) => x.impressions);
  const max = Math.max(...vals, 1);
  const pts = vals.map((v, i) => `${((i / (vals.length - 1)) * W).toFixed(1)},${(H - 2 - (v / max) * (H - 4)).toFixed(1)}`);
  const svg = document.createElementNS(SVG, "svg");
  svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
  svg.setAttribute("class", "spark");
  svg.setAttribute("role", "img");
  const first = weeks[0];
  const lastW = weeks[weeks.length - 1];
  svg.setAttribute(
    "aria-label",
    `${weeks.length} weeks from ${fmtDate.format(new Date(first.date))} to ${fmtDate.format(new Date(lastW.date))}`,
  );
  const title = document.createElementNS(SVG, "title");
  title.textContent = `${fmtDate.format(new Date(first.date))} – ${fmtDate.format(new Date(lastW.date))} · peak ${fmtInt.format(max)}/week`;
  const line = document.createElementNS(SVG, "polyline");
  line.setAttribute("points", pts.join(" "));
  svg.append(title, line);
  return svg;
}

function changeCell(c: number | null): HTMLElement {
  if (c === null) return h("span", { className: "muted", textContent: "—" });
  const pct = Math.round(c * 100);
  return h("span", { className: pct > 0 ? "up" : pct < 0 ? "down" : "muted", textContent: `${pct > 0 ? "+" : ""}${pct}%` });
}

const fmtStat = (v: number | null) => (v === null ? "—" : fmtInt.format(Math.round(v)));

function visibleBingRows(): { r: BingRow; s: BingStats }[] {
  const q = bingFilter.value.trim().toLowerCase();
  const list = [...bingRows.values()]
    .filter((r) => !q || r.keyword.toLowerCase().includes(q))
    .map((r) => ({ r, s: bingStats(r) }));
  const { key, dir } = bingSort;
  list.sort((a, b) => {
    if (key === "keyword") return a.r.keyword.localeCompare(b.r.keyword) * dir;
    const av = a.s[key];
    const bv = b.s[key];
    if (av === null || bv === null) return (av === null ? 1 : 0) - (bv === null ? 1 : 0);
    return (av - bv) * dir;
  });
  return list;
}

function renderBingTable(): void {
  const list = visibleBingRows();
  const multiCountry = new Set([...bingRows.values()].map((r) => r.country)).size > 1;

  bingTbody.replaceChildren(
    ...list.map(({ r, s }) =>
      h(
        "tr",
        {},
        h("td", { className: "col-kw" }, h("span", { className: "kw", textContent: r.keyword }), countryTag(r.country, multiCountry)),
        h("td", { className: "num", textContent: fmtStat(s.avg) }),
        h("td", { className: "num", textContent: fmtStat(s.broadAvg) }),
        h("td", { className: "num", textContent: fmtStat(s.last) }),
        h("td", { className: "num" }, changeCell(s.change)),
        h("td", { className: "col-trend" }, r.weeks.length ? sparkline(r.weeks) : h("span", { className: "muted small", textContent: "No data" })),
        h("td", { className: "col-act" }, removeButton(r.id, r.keyword)),
      ),
    ),
  );

  if (!list.length) {
    bingTbody.append(h("tr", {}, h("td", { colSpan: 7, className: "muted center pad", textContent: "No keywords match this filter." })));
  }

  const total = bingRows.size;
  $("bingRowCount").textContent = list.length === total ? `${total} keywords` : `${list.length} of ${total} keywords`;

  markSorted(bingSection, "bsort", bingSort.key, bingSort.dir);
}

bingTbody.addEventListener("click", (e) => {
  const id = (e.target as HTMLElement).closest("button")?.dataset.remove;
  if (!id) return;
  bingRows.delete(id);
  persistBing();
  render();
});

bingFilter.addEventListener("input", renderBingTable);

$("bingClearBtn").addEventListener("click", () => {
  if (!confirm(`Remove all ${bingRows.size} Bing keywords from your list?`)) return;
  bingRows.clear();
  persistBing();
  render();
  setStatus("");
});

// ---------- Sorting (both tables) ----------

const textFirst = (key: string) => key === "keyword" || key === "source";

makeSortable(resultsSection, "sort", (k) => {
  const key = k as SortKey;
  sort = sort.key === key ? { key, dir: sort.dir === 1 ? -1 : 1 } : { key, dir: textFirst(key) ? 1 : -1 };
  renderTable();
});

makeSortable(bingSection, "bsort", (k) => {
  const key = k as BingSortKey;
  bingSort = bingSort.key === key ? { key, dir: bingSort.dir === 1 ? -1 : 1 } : { key, dir: textFirst(key) ? 1 : -1 };
  renderBingTable();
});

// ---------- CSV export ----------

$("exportBtn").addEventListener("click", () =>
  downloadCsv(
    "keywords",
    ["keyword", "country", "volume", "cpc", "competition", "source", "related_to", "overlap"],
    visibleRows().map((r) => [
      r.keyword,
      r.country,
      r.volume,
      r.cpc,
      r.competition,
      r.source === "seed" ? "searched" : "related",
      r.parents.join("; "),
      r.overlap,
    ]),
  ),
);

const round = (v: number | null, dp = 0) => (v === null ? null : Number(v.toFixed(dp)));

$("bingExportBtn").addEventListener("click", () =>
  downloadCsv(
    "bing-keywords",
    ["keyword", "country", "language", "weeks", "avg_weekly_impressions", "avg_weekly_broad_impressions", "latest_week_impressions", "change_4w_pct"],
    visibleBingRows().map(({ r, s }) => [
      r.keyword,
      r.country,
      r.language,
      r.weeks.length,
      round(s.avg),
      round(s.broadAvg),
      s.last,
      s.change === null ? null : round(s.change * 100, 1),
    ]),
  ),
);

$("bingExportWeeksBtn").addEventListener("click", () =>
  downloadCsv(
    "bing-keywords-weekly",
    ["keyword", "country", "language", "week", "impressions", "broad_impressions"],
    visibleBingRows().flatMap(({ r }) => r.weeks.map((w) => [r.keyword, r.country, r.language, w.date, w.impressions, w.broadImpressions])),
  ),
);

// ---------- Render ----------

function render(): void {
  const isBing = source === "bing";
  const count = isBing ? bingRows.size : rows.size;
  resultsSection.hidden = isBing || rows.size === 0;
  bingSection.hidden = !isBing || bingRows.size === 0;
  emptySection.hidden = count > 0;
  $("emptyText").textContent = isBing
    ? "No Bing keywords yet. Enter your Bing Webmaster Tools API key in the left panel and search for a keyword to see its weekly Bing impressions."
    : "Your research list is empty. Configure your API keys in the left panel and search for a keyword to start; related keywords are added automatically.";
  if (isBing) {
    if (bingRows.size) renderBingTable();
  } else {
    renderSummary();
    if (rows.size) renderTable();
  }
  updateHeaderMetrics();
}

// ---------- Other tabs ----------

function sendToVolumes(keywords: string[], country: string): void {
  setTab("volumes");
  if (source !== "seodata") setSource("seodata");
  countrySelect.value = country;
  void runLookups(keywords, country, true);
}

const ctx: TabContext = {
  setStatus,
  setBusy,
  isBusy: () => busy,
  getBingKey: () => bingKey,
  requireBingKey: () => {
    if (bingKey) return true;
    setPanelOpen(true, "bingKeyInput");
    setStatus("Bing API Key Required: Enter your Bing Webmaster Tools API key in the left panel first.", "error");
    return false;
  },
  sendToVolumes,
};

const ideasTab = createIdeasTab(ctx);
const trendsTab = createTrendsTab(ctx);
const questionsTab = createQuestionsTab(ctx);
const mySiteTab = createMySiteTab(ctx, () => countrySelect.value);

// ---------- Boot ----------

renderSeodataKey();
renderBingKey();
setSource(source);
setTab(tab);

// ---------- About Modal Dialogue ----------

const about = document.getElementById("about-dialog") as HTMLDialogElement | null;
const openAbout = () => {
  if (about && !about.open) about.showModal();
};
document.getElementById("btn-about")?.addEventListener("click", openAbout);
document.getElementById("btn-close-about")?.addEventListener("click", () => about?.close());
about?.addEventListener("click", (e) => {
  if (e.target === about) about.close();
});
about?.addEventListener("close", () => {
  if (location.hash === "#about-keyword-research") {
    history.replaceState(null, "", location.pathname + location.search);
  }
});
if (location.hash === "#about-keyword-research") openAbout();
