// Small helpers for building the page.

export const $ = <T extends HTMLElement = HTMLElement>(id: string) => {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing #${id}`);
  return el as T;
};

export type Child = Node | string | null | false | undefined;

export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Partial<HTMLElementTagNameMap[K]> & { dataset?: Record<string, string> } = {},
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  const { dataset, ...rest } = props;
  Object.assign(el, rest);
  if (dataset) Object.assign(el.dataset, dataset);
  for (const c of children) if (c) el.append(c);
  return el;
}

/** A button that does something, rather than sending a form. */
export function button(props: Partial<HTMLButtonElement> & { dataset?: Record<string, string> }, onClick: () => void, ...children: Child[]): HTMLButtonElement {
  const el = h("button", { type: "button", ...props }, ...children);
  el.addEventListener("click", onClick);
  return el;
}

/** A choice in a menu. */
export const option = (value: string, textContent = value) => h("option", { value, textContent });

const SVG_NS = "http://www.w3.org/2000/svg";

export function svg<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs: Record<string, string | number> = {},
  ...children: Child[]
): SVGElementTagNameMap[K] {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  for (const c of children) if (c) el.append(c);
  return el;
}

/** Closes a dialogue when the visitor clicks the area around it. Its padding must be on an inner element. */
export const closeOnBackdrop = (dialog: HTMLDialogElement) =>
  dialog.addEventListener("click", (e) => {
    if (e.target === dialog) dialog.close();
  });
