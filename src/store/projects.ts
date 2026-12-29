// Projects: each one has its own keyword lists, notes and priority weights.

import type { ProjectBackup } from "../core/backup";
import { createEvent } from "../core/event";
import { isRecord, isText } from "../core/guards";
import { DEFAULT_WEIGHTS, readWeights, type Weights } from "../core/priority";
import { createSharedList } from "./shared-list";
import { loadJSON, local, safeSet, saveJSON } from "./storage";

export interface Project {
  id: string;
  name: string;
  notes: string;
  /** The opening words of the client report. */
  reportIntro: string;
  weights: Weights;
}

const PROJECTS_KEY = "kx.projects";
const CURRENT_KEY = "kx.project";
/** Lists saved before projects existed belong to this one, and stay under their old names. */
const FIRST_ID = "first";
const FIRST_NAME = "My keywords";
const LISTS = ["kx.rows", "kx.bingRows"] as const;
export type ListName = (typeof LISTS)[number];

const create = (id: string, name: string): Project => ({ id, name, notes: "", reportIntro: "", weights: { ...DEFAULT_WEIGHTS } });

function readProject(v: unknown): Project | null {
  if (!isRecord(v) || !isText(v.id) || !isText(v.name)) return null;
  return { id: v.id, name: v.name, notes: isText(v.notes) ? v.notes : "", reportIntro: isText(v.reportIntro) ? v.reportIntro : "", weights: readWeights(v.weights) };
}

/** Lists whose project is missing, perhaps because the list of projects was damaged. */
function findLost(known: Project[]): Project[] {
  try {
    const ids = Object.keys(local()).flatMap((key) => {
      const [found, , id = FIRST_ID] = /^kx\.(rows|bingRows)(?:\.(p\w+))?$/.exec(key) ?? [];
      return found ? [id] : [];
    });
    return [...new Set(ids)].filter((id) => !known.some((p) => p.id === id)).map((id) => create(id, id === FIRST_ID ? FIRST_NAME : "Recovered project"));
  } catch {
    return [];
  }
}

const list = createSharedList(() => PROJECTS_KEY, readProject);
const { items } = list;

function load(): Project {
  list.load();
  const saved = items.size;
  for (const project of findLost([...items.values()])) items.set(project.id, project);
  if (!items.size) items.set(FIRST_ID, create(FIRST_ID, FIRST_NAME));
  // Saved straight away, so that if another tab deletes one it doesn't look new here.
  if (items.size > saved) list.save();
  return [...items.values()].find((p) => p.id === loadJSON(CURRENT_KEY)) ?? firstProject();
}

const firstProject = (): Project => items.values().next().value!; // There is always at least one.
let current = load();

export const allProjects = () => [...items.values()];

export const currentProject = () => current;
/** Runs after another project is opened. */
export const projectOpened = createEvent();
/** Runs after a project is added, removed or edited. */
export const projectsChanged = createEvent();

/** Where a project keeps a list. */
export const listKey = (list: ListName, { id }: Project = current) => (id === FIRST_ID ? list : `${list}.${id}`);

/** Returns false when the browser wouldn't save it. */
export function saveProjects(): boolean {
  const saved = list.save();
  projectsChanged.emit();
  return saved;
}

export function openProject(project: Project): void {
  current = project;
  saveJSON(CURRENT_KEY, project.id);
  projectOpened.emit();
  projectsChanged.emit();
}

/** The random part keeps projects made in the same moment apart. */
const newId = () => `p${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

export function addProject(name: string): boolean {
  const project = create(newId(), name);
  items.set(project.id, project);
  const saved = saveProjects();
  openProject(project);
  return saved;
}

/** "Acme", or "Acme (2)" if there is one already. */
function freeName(name: string, taken: Set<string>): string {
  let free = name;
  for (let n = 2; taken.has(free); n++) free = `${name} (${n})`;
  return free;
}

/**
 * Adds projects from a backup beside those already here, opens the first and returns
 * their names. Returns null, and changes nothing, when the browser has no room for them all.
 * `isEmpty` is whether the open project has no keywords.
 */
export function restoreProjects(backups: ProjectBackup[], isEmpty: boolean): string[] | null {
  // A new visitor has one empty project, which the restored ones replace.
  const { id, name, notes, reportIntro } = current;
  const empty = isEmpty && items.size === 1 && id === FIRST_ID && name === FIRST_NAME && !notes && !reportIntro ? current : null;
  const taken = new Set(empty ? [] : allProjects().map((p) => p.name));
  const written: string[] = [];
  const added: Project[] = [];
  const undo = () => {
    for (const { id } of added) items.delete(id);
    for (const key of written) safeSet(local, key, null);
    return null;
  };
  for (const { rows, bingRows, name, ...about } of backups) {
    const project = { ...about, id: newId(), name: freeName(name, taken) };
    taken.add(project.name);
    added.push(project);
    items.set(project.id, project);
    for (const [list, saved] of [["kx.rows", rows], ["kx.bingRows", bingRows]] as const) {
      if (!saved.length) continue;
      written.push(listKey(list, project));
      if (!saveJSON(listKey(list, project), saved)) return undo();
    }
  }
  if (!list.save()) return undo();
  if (empty) {
    items.delete(empty.id);
    list.save();
  }
  openProject(added[0]);
  return added.map((p) => p.name);
}

/** Removes the open project and its lists, then opens another. There is always at least one. */
export function deleteCurrentProject(): void {
  if (items.size < 2) return;
  for (const name of LISTS) for (const key of [listKey(name), `${listKey(name)}.damaged`]) safeSet(local, key, null);
  items.delete(current.id);
  saveProjects();
  openProject(firstProject());
}

/** Takes in changes to projects made in another tab. */
export function pullProjects(): void {
  list.pull();
  projectsChanged.emit();
}

/** Opens another project if this one was deleted in another tab. */
export function leaveDeletedProject(): void {
  if (!items.has(current.id)) openProject(firstProject());
}

/** Whether this is where the projects themselves are saved. */
export const isProjectsKey = (key: string) => key === PROJECTS_KEY;
