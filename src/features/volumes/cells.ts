import { countryName } from "../../core/countries";
import type { Column } from "../../ui/table";
import { button, h } from "../../ui/dom";

export const countryTag = (country: string) => h("span", { className: "cc", textContent: country.toUpperCase(), title: countryName(country) });

/** The last column: a Remove button, after any buttons of the table's own. */
export function actionsColumn<T extends { id: string; keyword: string }>(remove: (row: T) => void, extra?: (row: T) => HTMLElement | null): Column<T> {
  return {
    label: "Actions",
    hideLabel: true,
    className: "col-act",
    cell: (row) => [extra?.(row), button({ className: "icon-btn", textContent: "×", title: "Remove from list", ariaLabel: `Remove ${row.keyword}` }, () => remove(row))],
  };
}
