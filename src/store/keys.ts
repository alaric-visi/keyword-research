// The visitor's own API keys. A key is kept for this tab only unless they tick "remember".

import { createEvent, type AppEvent } from "../core/event";
import { local, safeGet, safeSet, session } from "./storage";

export interface ApiKey {
  readonly value: string | null;
  readonly remembered: boolean;
  readonly changed: AppEvent<[]>;
  /** Saves the key, or removes it when it's empty. */
  save(value: string, remember: boolean): void;
}

function createKey(name: string): ApiKey {
  const remembered = safeGet(local, name);
  const state = { value: remembered || safeGet(session, name), remembered: !!remembered, changed: createEvent() };
  return Object.assign(state, {
    save(value: string, remember: boolean) {
      state.value = value || null;
      safeSet(session, name, state.value);
      state.remembered = remember && !!value && safeSet(local, name, value);
      if (!state.remembered) safeSet(local, name, null);
      state.changed.emit();
    },
  });
}

export const seodataKey = createKey("kx.apiKey");
export const bingKey = createKey("kx.bingKey");
/** "login:password" */
export const dataForSeoLogin = createKey("kx.dataForSeo");
