/**
 * Spanish text of an active filter («Lengua: Náhuatl», «Año: de 1990 a 2025», «Hablantes (%): 1 o más»,
 * «Nombre contiene «san»») from the language-free `describeControl` of the filter library.
 */
import { t } from "@/i18n";
import {
  classifyColumnType,
  describeControl,
  type ColumnKind,
  type FilterControl,
} from "@/lib/filterControls";
import type { ColumnInfo } from "@/types/nodes";
import { displayNumber, optionText } from "./shared";

function show(value: string | number, kind: ColumnKind | undefined): string {
  return typeof value === "number" ? displayNumber(value) : optionText(value, kind);
}

/** The text of one control, or null when it is not active. */
export function describeFilterText(control: FilterControl, kind?: ColumnKind): string | null {
  const description = describeControl(control, kind);
  const [first, second] = description.values;
  const label = description.label;
  switch (description.kind) {
    case "equals":
      return t("nodes.controls.describe.equals", { label, value: show(first, kind) });
    case "contains":
      return t("nodes.controls.describe.contains", { label, value: String(first) });
    case "atLeast":
      return t("nodes.controls.describe.atLeast", { label, value: show(first, kind) });
    case "atMost":
      return t("nodes.controls.describe.atMost", { label, value: show(first, kind) });
    case "between":
      return t("nodes.controls.describe.between", { label, from: show(first, kind), to: show(second, kind) });
    case "from":
      return t("nodes.controls.describe.from", { label, value: show(first, kind) });
    case "to":
      return t("nodes.controls.describe.to", { label, value: show(first, kind) });
    default:
      return null;
  }
}

/** Texts of the active filters of a step, in order, given the upstream columns (for «Sí» / «No»). */
export function describeActiveFilters(controls: readonly FilterControl[] | undefined, columns: readonly ColumnInfo[] | undefined): string[] {
  const kinds = new Map((columns ?? []).map((column) => [column.name, classifyColumnType(column.type)] as const));
  const texts: string[] = [];
  for (const control of controls ?? []) {
    const text = describeFilterText(control, kinds.get(control.column));
    if (text !== null) texts.push(text);
  }
  return texts;
}
