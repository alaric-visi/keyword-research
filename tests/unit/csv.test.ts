import { describe, expect, it } from "vitest";
import { csvCell } from "../../src/core/csv";

describe("csvCell", () => {
  it("exports negative numbers as numbers", () => {
    expect(csvCell(-12.3)).toBe("-12.3");
  });
  it.each(["=1+1", "+44", "-2+3", "@cmd", "\tx"])("neutralises the formula-like text %j", (text) => {
    expect(csvCell(text)).toBe(`'${text}`);
  });
  it.each([
    ["a,b", '"a,b"'],
    ['say "hi"', '"say ""hi"""'],
    ["a\nb", '"a\nb"'],
    ["a\rb", '"a\rb"'],
  ])("quotes %j", (raw, cell) => {
    expect(csvCell(raw)).toBe(cell);
  });
  it.each([null, undefined])("leaves %s blank", (v) => {
    expect(csvCell(v)).toBe("");
  });
});
