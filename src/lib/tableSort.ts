export type SortDirection = "asc" | "desc";

/** Header clicks toggle: a new column starts ascending, the same ascending column flips to descending. */
export function nextSortDirection(currentColumn: string | undefined, currentDirection: SortDirection | undefined, column: string): SortDirection {
  return currentColumn === column && currentDirection === "asc" ? "desc" : "asc";
}
