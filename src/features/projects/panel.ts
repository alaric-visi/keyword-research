// The drawer for opening, adding, renaming and deleting projects.

import { plural } from "../../core/keywords";
import { addProject, allProjects, currentProject, deleteCurrentProject, listKey, openProject, projectsChanged, saveProjects } from "../../store/projects";
import { loadJSON } from "../../store/storage";
import { $, button, h } from "../../ui/dom";
import { setupDrawer } from "../../ui/drawer";
import { busyChanged, isBusy, setStatus } from "../../ui/status";
import { initBackup } from "./backup";
import { bingRows, listsChanged, rows } from "./lists";

const panel = setupDrawer("projectPanel");
const name = $<HTMLInputElement>("projectName");
const notes = $<HTMLTextAreaElement>("projectNotes");
const newName = $<HTMLInputElement>("projectNew");
const CANT_SAVE = "Your browser couldn't save this, because its storage is full or blocked.";

const countIn = (key: string) => {
  const saved = loadJSON(key);
  return Array.isArray(saved) ? saved.length : 0;
};

/** Only while the drawer is open, because counting means reading every project's lists. */
function renderList(): void {
  if (!panel.open) return;
  const list = $("projectList");
  const hadFocus = list.contains(document.activeElement);
  list.replaceChildren(
    ...allProjects().map((project) => {
      const on = project === currentProject();
      const count = on ? rows.size + bingRows.size : countIn(listKey("kx.rows", project)) + countIn(listKey("kx.bingRows", project));
      const choose = () => {
        if (project === currentProject()) return;
        openProject(project);
        setStatus(`Opened “${project.name}”.`, "ok");
      };
      return h(
        "li",
        {},
        button(
          { className: "project", disabled: isBusy(), ariaPressed: String(on) },
          choose,
          h("span", { textContent: project.name }),
          h("span", { className: "muted small", textContent: plural(count, "keyword") }),
        ),
      );
    }),
  );
  if (hadFocus) list.querySelector<HTMLElement>("[aria-pressed=true]")?.focus();
}

function render(): void {
  const project = currentProject();
  $("projectPillText").textContent = project.name;
  if (document.activeElement !== name) name.value = project.name;
  if (document.activeElement !== notes) notes.value = project.notes;
  $<HTMLButtonElement>("projectDelete").disabled = allProjects().length < 2 || isBusy();
  $<HTMLButtonElement>("projectAdd").disabled = isBusy();
  renderList();
}

function remove(): void {
  const project = currentProject();
  const count = rows.size + bingRows.size;
  if (!confirm(`Delete “${project.name}” and its ${plural(count, "keyword")}? This can't be undone.`)) return;
  deleteCurrentProject();
  setStatus(`Deleted “${project.name}”.`, "ok");
}

export function initProjects(): void {
  $("projectPill").addEventListener("click", () => {
    panel.showModal();
    renderList();
  });
  $("projectForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const wanted = newName.value.trim();
    if (!wanted || isBusy()) return;
    const saved = addProject(wanted);
    newName.value = "";
    setStatus(saved ? `Started “${wanted}”.` : CANT_SAVE, saved ? "ok" : "error");
    panel.close();
  });
  name.addEventListener("change", () => {
    const project = currentProject();
    project.name = name.value.trim() || project.name;
    name.value = project.name;
    if (!saveProjects()) setStatus(CANT_SAVE, "error");
  });
  notes.addEventListener("change", () => {
    currentProject().notes = notes.value.trim();
    if (!saveProjects()) setStatus(CANT_SAVE, "error");
  });
  $("projectDelete").addEventListener("click", remove);
  initBackup();
  for (const event of [projectsChanged, listsChanged]) event.on(render);
  busyChanged.on(render);
  render();
}
