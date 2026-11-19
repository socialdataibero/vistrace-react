/**
 * Spanish text of an active filter («Lengua: Náhuatl», «Lengua: Maya, Náhuatl y Zapoteco», «Año: de 1990 a
 * 2025», «Hablantes (%): 1 o más», «Nombre contiene «san»») from the language-free `describeControl` of the
 * filter library.
 */
import { t } from "@/i18n";
import { formatList } from "@/i18n/format";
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

/** Up to this many values are listed in full; with more, the first LIST_SHOWN and «y N más». */
const LIST_MAX = 4;
const LIST_SHOWN = 3;

/** «A, B y C», or «A, B, C y 5 más» with more than four values. */
function showList(values: readonly (string | number)[], kind: ColumnKind | undefined): string {
  const texts = values.map((value) => show(value, kind));
  if (texts.length <= LIST_MAX) return formatList(texts);
  return formatList([...texts.slice(0, LIST_SHOWN), t("nodes.controls.describe.more", { count: texts.length - LIST_SHOWN })]);
}

/** The text of one control, or null when it is not active. */
export function describeFilterText(control: FilterControl, kind?: ColumnKind): string | null {
  const description = describeControl(control, kind);
  const [first, second] = description.values;
  const label = description.label;
  switch (description.kind) {
    case "equals":
      return t("nodes.controls.describe.equals", { label, value: show(first, kind) });
    case "anyOf":
      return t("nodes.controls.describe.anyOf", { label, values: showList(description.values, kind) });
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
