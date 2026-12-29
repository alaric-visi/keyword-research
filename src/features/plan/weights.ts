// The weights behind the priority score, and an explanation of how it's worked out.

import { DEFAULT_WEIGHTS, explainPriority, PART_LABEL, PART_RULE, PARTS, type Part } from "../../core/priority";
import type { PlannedTopic } from "../../core/plan";
import { sum } from "../../core/sum";
import { currentProject, projectsChanged, saveProjects } from "../../store/projects";
import { $, h } from "../../ui/dom";

const sliders = new Map<Part, { input: HTMLInputElement; share: HTMLElement }>();

function render(): void {
  const { weights } = currentProject();
  const total = sum(PARTS, (p) => weights[p]);
  for (const [part, { input, share }] of sliders) {
    const percent = `${total ? Math.round((weights[part] / total) * 100) : 0}%`;
    input.value = String(weights[part]);
    input.ariaValueText = `${percent} of the score`;
    share.textContent = percent;
  }
}

/** Shows the sum for the topic at the top of the list, as an example. */
export function showExample(topic: PlannedTopic | undefined): void {
  $("scoreExample").textContent = topic ? `For example, “${topic.main.keyword}”: ${explainPriority(topic.priority, currentProject().weights)}` : "";
}

export function initWeights(changed: () => void): void {
  const update = () => {
    saveProjects();
    changed();
  };
  $("weights").append(
    ...PARTS.map((part) => {
      const input = h("input", { type: "range", min: "0", max: "100", step: "5", id: `weight-${part}` });
      const share = h("output");
      sliders.set(part, { input, share });
      input.addEventListener("input", () => {
        currentProject().weights[part] = Number(input.value);
        update();
      });
      return h("div", { className: "weight" }, h("label", { htmlFor: input.id, textContent: PART_LABEL[part] }), share, input, h("p", { className: "hint", textContent: PART_RULE[part] }));
    }),
  );
  $("weightsReset").addEventListener("click", () => {
    currentProject().weights = { ...DEFAULT_WEIGHTS };
    update();
  });
  projectsChanged.on(render);
  render();
}
