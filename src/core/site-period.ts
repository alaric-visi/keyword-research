// Which dates to ask Google Search Console for, and its figures by date.

export interface Figures {
  clicks: number;
  impressions: number;
  /** Average position. */
  position: number;
}
export interface FiguresWithCtr extends Figures {
  ctr: number;
}
export interface DateFigures extends Figures {
  /** yyyy-mm-dd, in US Pacific time. */
  date: string;
}
export interface PageFigures extends FiguresWithCtr {
  page: string;
}
export interface QueryPageFigures extends Figures {
  query: string;
  page: string;
}

/** Both dates are included. */
export interface DateRange {
  from: string;
  to: string;
}

const DAY = 86_400_000;
/** Google keeps 16 months. */
const HISTORY_DAYS = 480;
/** Final figures arrive two or three days late; Google suggests looking back 10 days for the latest. */
const LATEST_WITHIN = 10;
const USUAL_DELAY = 3;

export const addDays = (date: string, days: number) => new Date(Date.parse(date) + days * DAY).toISOString().slice(0, 10);
const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / DAY);

/** Google dates its figures in US Pacific time. */
export const pacificToday = (now = new Date()) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);

/** Enough dates for the period and the one before it, or as far back as Google goes. */
export const datesToAsk = (days: number, today: string): DateRange => ({ from: addDays(today, -Math.min(HISTORY_DAYS, 2 * days + LATEST_WITHIN)), to: today });

export interface Period {
  now: DateRange;
  /** The same number of days before, or null when Google hasn't enough history for a fair comparison. */
  before: DateRange | null;
}

/** Works out the period from the dates Google has figures for. */
export function periodFrom(dates: DateFigures[], days: number, today: string): Period {
  const latest = dates.reduce((max, d) => (d.date > max ? d.date : max), "");
  const to = latest && daysBetween(latest, today) <= LATEST_WITHIN ? latest : addDays(today, -USUAL_DELAY);
  const now = { from: addDays(to, 1 - days), to };
  const before = { from: addDays(now.from, -days), to: addDays(now.from, -1) };
  const covered = within(dates, before).length;
  // A site added to Search Console part-way through would seem to have shot up.
  return { now, before: covered >= days / 2 ? before : null };
}

export const within = (dates: DateFigures[], { from, to }: DateRange) => dates.filter((d) => d.date >= from && d.date <= to);

const LONG = 120;

/** Impressions for each day, or each week of a long period. Google leaves out days with none. */
export function impressionsOverTime(dates: DateFigures[], { from, to }: DateRange): { points: { date: string; impressions: number }[]; period: "day" | "week" } {
  const byDate = new Map(dates.map((d) => [d.date, d.impressions]));
  const days = daysBetween(from, to) + 1;
  const step = days > LONG ? 7 : 1;
  const points = [];
  // Counted from the end, so the latest week is a whole one. An odd few days at the start are left out.
  for (let end = to; daysBetween(from, end) + 1 >= step; end = addDays(end, -step)) {
    let impressions = 0;
    for (let i = 0; i < step; i++) impressions += byDate.get(addDays(end, -i)) ?? 0;
    points.unshift({ date: addDays(end, 1 - step), impressions });
  }
  return { points, period: step === 7 ? "week" : "day" };
}
