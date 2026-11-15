// Browser storage can be missing or throw (private windows, blocked site data),
// so every access is guarded and the app keeps working from memory.

function safeGet(store: () => Storage, key: string): string | null {
  try {
    return store().getItem(key);
  } catch {
    return null;
  }
}

function safeSet(store: () => Storage, key: string, value: string | null): void {
  try {
    if (value === null) store().removeItem(key);
    else store().setItem(key, value);
  } catch {
    /* storage unavailable */
  }
}

const local = () => window.localStorage;
const session = () => window.sessionStorage;

export interface KeyStore {
  load(): { key: string | null; remembered: boolean };
  save(key: string, remember: boolean): void;
  clear(): void;
}

/** A key is kept for this tab only unless the visitor ticks "remember". */
function makeKeyStore(KEY: string): KeyStore {
  let memoryKey: string | null = null;
  return {
    load() {
      const remembered = safeGet(local, KEY);
      if (remembered) return { key: remembered, remembered: true };
      return { key: safeGet(session, KEY) ?? memoryKey, remembered: false };
    },
    save(key, remember) {
      memoryKey = key;
      safeSet(session, KEY, key);
      safeSet(local, KEY, remember ? key : null);
    },
    clear() {
      memoryKey = null;
      safeSet(session, KEY, null);
      safeSet(local, KEY, null);
    },
  };
}

export const keyStore = makeKeyStore("kx.apiKey");
export const bingKeyStore = makeKeyStore("kx.bingKey");

export function loadJSON<T>(key: string, fallback: T): T {
  const raw = safeGet(local, key);
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function saveJSON(key: string, value: unknown): void {
  safeSet(local, key, JSON.stringify(value));
}
