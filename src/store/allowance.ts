// How many seodata.dev lookups are left. With a key the provider tells us;
// without one we count on this device, so the number is only an estimate.

import { createEvent } from "../core/event";
import { isNumber, isRecord } from "../core/guards";
import { plural } from "../core/keywords";
import { ApiError, fetchAccount } from "../sources/seodata";
import { seodataKey } from "./keys";
import { loadJSON, saveJSON } from "./storage";

const ANON_DAILY = 20;
const ANON_KEY = "kx.anonUsage";

/** remaining is null when the plan has no limit. */
export interface Allowance {
  remaining: number | null;
  estimated: boolean;
}

const today = () => new Date().toISOString().slice(0, 10); // The limit resets at 00:00 UTC.

function anonUsed(): number {
  const saved = loadJSON(ANON_KEY);
  return isRecord(saved) && saved.day === today() && isNumber(saved.used) ? saved.used : 0;
}

export const countAnonymousLookup = () => void saveJSON(ANON_KEY, { day: today(), used: anonUsed() + 1 });

/** For when seodata.dev says the limit is reached, perhaps after lookups on another device. */
export const markAnonymousUsedUp = () => void saveJSON(ANON_KEY, { day: today(), used: ANON_DAILY });

async function fetchAllowance(apiKey: string | null, signal?: AbortSignal): Promise<Allowance> {
  if (!apiKey) return { remaining: Math.max(0, ANON_DAILY - anonUsed()), estimated: true };
  return { remaining: (await fetchAccount(apiKey, signal)).remaining, estimated: false };
}

let latest: Allowance | null = null;

/** Null until it's known, or when the provider can't say. */
export const currentAllowance = () => latest;
export const allowanceChanged = createEvent<[{ keyRejected: boolean }]>();

export async function refreshAllowance(signal?: AbortSignal): Promise<void> {
  const key = seodataKey.value;
  let keyRejected = false;
  const found = await fetchAllowance(key, signal).catch((err: unknown) => {
    keyRejected = err instanceof ApiError && err.status === 401;
    return null;
  });
  if (key !== seodataKey.value) return; // The key changed while we were asking.
  latest = found;
  allowanceChanged.emit({ keyRejected });
}

export function describeAllowance({ remaining, estimated }: Allowance): string {
  if (remaining === null) return "Unlimited lookups.";
  return `${estimated ? "About " : ""}${plural(remaining, "lookup")} left${estimated ? " today without a key" : ""}.`;
}
