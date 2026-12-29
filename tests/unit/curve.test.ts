import { describe, expect, it } from "vitest";
import { smoothPath } from "../../src/core/curve";

const ys = (path: string) => [...path.matchAll(/,(-?[\d.]+)/g)].map((m) => Number(m[1]));

describe("smoothPath", () => {
  it("passes through every point", () => {
    const path = smoothPath([{ x: 0, y: 5 }, { x: 10, y: 1 }, { x: 20, y: 9 }]);
    expect(path).toMatch(/^M0\.0,5\.0C/);
    expect(path).toContain(" 10.0,1.0C");
    expect(path.endsWith(" 20.0,9.0")).toBe(true);
  });
  it("never goes beyond the data, even around a sudden spike", () => {
    const values = [10, 10, 10, 100, 12, 10, 10];
    const all = ys(smoothPath(values.map((y, i) => ({ x: i * 10, y }))));
    expect(Math.min(...all)).toBe(10);
    expect(Math.max(...all)).toBe(100);
  });
  it("copes with one point and none", () => {
    expect(smoothPath([{ x: 1, y: 2 }])).toBe("M1.0,2.0");
    expect(smoothPath([])).toBe("");
  });
});
