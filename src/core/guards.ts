// Small checks for data the app doesn't control: provider responses and
// whatever an older version (or another tool) left in browser storage.

export type Json = Record<string, unknown>;

export const isRecord = (v: unknown): v is Json => typeof v === "object" && v !== null && !Array.isArray(v);
export const isNumber = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
export const isText = (v: unknown): v is string => typeof v === "string" && v.trim() !== "";
export const isDate = (v: unknown): v is string => typeof v === "string" && !Number.isNaN(Date.parse(v));

/** The objects in a list, or an empty list when it isn't one. */
export const records = (v: unknown): Json[] => (Array.isArray(v) ? v.filter(isRecord) : []);
export const texts = (v: unknown): string[] => (Array.isArray(v) ? v.filter(isText) : []);

/** Links from providers go into href, so only web addresses are accepted. */
export const isWebUrl = (v: unknown): v is string => typeof v === "string" && /^https?:\/\//i.test(v);
