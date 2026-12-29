import { expect, it } from "vitest";
import { mapLimit } from "../../src/core/map-limit";

const pause = () => new Promise((resolve) => setTimeout(resolve, 1));

it("keeps results in order, with only so many running at once", async () => {
  let running = 0;
  let most = 0;
  const doubled = await mapLimit([1, 2, 3, 4, 5], 2, async (n) => {
    most = Math.max(most, ++running);
    await pause();
    running--;
    return n * 2;
  });
  expect(doubled).toEqual([2, 4, 6, 8, 10]);
  expect(most).toBe(2);
});

it("starts nothing new after a failure", async () => {
  let started = 0;
  const work = mapLimit(Array.from({ length: 20 }, (_, i) => i), 2, async (i) => {
    started++;
    await pause();
    if (i === 0) throw new Error("down");
  });
  await expect(work).rejects.toThrow("down");
  const atFailure = started;
  await new Promise((resolve) => setTimeout(resolve, 40));
  expect(started).toBe(atFailure);
});
