// The questions people type into Google, grouped by question word, with tick boxes.

import { countryName } from "../../core/countries";
import { messageOf } from "../../core/http";
import { plural } from "../../core/keywords";
import type { QuestionGroup } from "../../core/question-groups";
import { $, h } from "../../ui/dom";
import { setupTickedActions } from "../ticked-actions";
import type { SearchedQuestions } from "./autocomplete";

const box = $("askedGroups");
let country = "us";

const ticked = () => [...box.querySelectorAll<HTMLInputElement>("input:checked")].map((input) => input.value);
const updateActions = setupTickedActions({ volumes: "questionsSend", add: "questionsAdd", noun: "questions", ticked, country: () => country });

function group({ word, questions }: QuestionGroup, open: boolean): HTMLElement {
  const items = questions.map((q) => h("li", {}, h("label", { className: "check" }, h("input", { type: "checkbox", value: q }), h("span", { textContent: q }))));
  return h("details", { className: "asked-group", open }, h("summary", {}, word, h("span", { textContent: String(questions.length) })), h("ul", {}, ...items));
}

export function renderSearched(result: PromiseSettledResult<SearchedQuestions>, searchCountry: string): void {
  country = searchCountry;
  $("askedMeta").textContent = `Google autocomplete, ${countryName(country)}`;
  const message = (text: string) => h("p", { className: "asked-message", textContent: text });
  if (result.status === "rejected") box.replaceChildren(message(messageOf(result.reason)));
  else {
    const { groups, problem } = result.value;
    // Long lists would push the discussions a long way down a phone.
    const wide = window.matchMedia("(min-width: 761px)").matches;
    box.replaceChildren(...groups.map((g, i) => group(g, wide || !i)), ...(groups.length ? [] : [message("Nobody seems to search for questions about this.")]), ...(problem ? [message(problem)] : []));
  }
  updateActions();
}

export const countSearched = ({ groups }: SearchedQuestions) => groups.reduce((n, g) => n + g.questions.length, 0);
export const describeSearched = (result: SearchedQuestions) => plural(countSearched(result), "searched question");

export function initSearched(): void {
  box.addEventListener("change", updateActions);
}
