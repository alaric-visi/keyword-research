import { $, closeOnBackdrop } from "./dom";

/** Wires up a panel at the side of the page. It needs a Close button with the id "<id>Close". */
export function setupDrawer(id: string): HTMLDialogElement {
  const drawer = $<HTMLDialogElement>(id);
  $(`${id}Close`).addEventListener("click", () => drawer.close());
  closeOnBackdrop(drawer);
  return drawer;
}
