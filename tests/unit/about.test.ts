import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { fillAbout } from "../../src/content/about";

const page = fillAbout(readFileSync("index.html", "utf8"));
const unescape = (html: string) => html.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");

describe("the About text", () => {
  const data = JSON.parse(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(page)![1]) as {
    "@graph": [{ featureList: string[] }, { mainEntity: { name: string; acceptedAnswer: { text: string } }[] }];
  };
  const [app, faq] = data["@graph"];

  it("shows visitors and search engines the same questions and answers", () => {
    const shown = [...page.matchAll(/<summary>(.*?)<\/summary><p>(.*?)<\/p>/g)].map(([, q, a]) => [unescape(q), unescape(a)]);
    expect(shown).toHaveLength(12);
    expect(faq.mainEntity.map((q) => [q.name, q.acceptedAnswer.text])).toEqual(shown);
  });
  it("describes the same modes in both", () => {
    const shown = [...page.matchAll(/<tr><td><strong>(.*?)<\/strong><\/td><td>(.*?)<\/td>/g)].map(([, name, gives]) => `${unescape(name)}: ${unescape(gives)}`);
    expect(shown).toHaveLength(7);
    expect(app.featureList).toEqual(shown);
  });
  it("leaves no placeholder behind, and rejects an unknown one", () => {
    expect(page).not.toContain("{{");
    expect(() => fillAbout("{{nope}}")).toThrow("nope");
  });
});
