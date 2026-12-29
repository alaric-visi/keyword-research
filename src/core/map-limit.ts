/** Runs fn over items with at most `limit` in flight; results keep input order. Starts nothing new after a failure. */
export async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T, i: number) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const i = next++;
      try {
        out[i] = await fn(items[i], i);
      } catch (err) {
        next = items.length;
        throw err;
      }
    }
  });
  await Promise.all(workers);
  return out;
}
