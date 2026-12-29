export interface AppEvent<A extends unknown[]> {
  /** Runs `fn` each time the event happens. */
  on(fn: (...args: A) => void): void;
  emit(...args: A): void;
}

/** Lets one part of the app announce a change without knowing who needs to hear about it. */
export function createEvent<A extends unknown[] = []>(): AppEvent<A> {
  const listeners: ((...args: A) => void)[] = [];
  return {
    on: (fn) => void listeners.push(fn),
    emit: (...args) => listeners.forEach((fn) => fn(...args)),
  };
}
