// Numbers and dates as the visitor sees them.

export const fmtInt = new Intl.NumberFormat("en-US");
export const fmtCompact = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 });
export const fmtMoney = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
export const fmtDate = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
const fmtMonth = new Intl.DateTimeFormat("en-US", { month: "short", year: "numeric", timeZone: "UTC" });
export const fmtPct = (fraction: number) => `${fraction > 0 ? "+" : ""}${Math.round(fraction * 100)}%`;
/** `month` is yyyy-mm. */
export const monthLabel = (month: string) => fmtMonth.format(new Date(`${month}-01T00:00:00Z`));
/** An unknown value shows as a dash. */
export const orDash = <T>(value: T | null, show: (value: T) => string) => (value === null ? "—" : show(value));
