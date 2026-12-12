/**
 * The filter bar of the "Filtro interactivo" step against the real dag store (src/stores/dagStore.ts) and the
 * real executor: only the transport (`@/db/duckdb`) is mocked, so the assertions see the exact stored config
 * and the exact SQL the step sends.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { DAGNode } from "@/engine/types";
import type { QueryResult } from "@/types/nodes";
import { t, tp } from "@/i18n";
import { dagStoreApi, useDagStore } from "@/stores/dagStore";
import { normalizeAIGraphPlan } from "@/lib/aiGraph";
import { OPEN_MAX, OPEN_MIN, type FilterControl } from "@/lib/filterControls";
import ControlsNodeBody from "../ControlsNode";
import { resetColumnProfileCache } from "./useColumnProfile";

const db = vi.hoisted(() => ({
  executeQuery: vi.fn(),
  executeQueryLimited: vi.fn(),
}));

vi.mock("@/db/duckdb", () => ({
  executeQuery: db.executeQuery,
  executeQueryLimited: db.executeQueryLimited,
  importTableData: vi.fn(),
}));

const COLUMNS = [
  { name: "lengua", type: "VARCHAR", nullable: true },
  { name: "anio", type: "INTEGER", nullable: true },
  { name: "pct", type: "DOUBLE", nullable: true },
  { name: "activo", type: "BOOLEAN", nullable: true },
  { name: "fecha", type: "DATE", nullable: true },
  { name: "momento", type: "TIMESTAMP", nullable: true },
  { name: "nombre", type: "VARCHAR", nullable: true },
  { name: "datos", type: "JSON", nullable: true },
  { name: 'raro"col', type: "VARCHAR", nullable: true },
];

const ROWS = [
  { lengua: "Maya", anio: 1990, pct: 1.5, activo: true, fecha: "2020-01-05", momento: "2020-01-05 10:00:00", nombre: "san juan" },
  { lengua: "Náhuatl", anio: 2000, pct: 3, activo: false, fecha: "2021-06-01", momento: "2021-06-01 08:00:00", nombre: "Santa Ana" },
  { lengua: "Zapoteco", anio: 2025, pct: 7.25, activo: true, fecha: "2022-12-31", momento: "2022-12-31 23:00:00", nombre: "Oaxaca" },
];

const UPSTREAM_SQL = 'SELECT * FROM "t"';

function upstreamResult(totalRows = 10): QueryResult {
  return { columns: COLUMNS, rows: ROWS, totalRows, sql: UPSTREAM_SQL };
}

/** Answers the auxiliary queries from ROWS (distinct values / bounds), like DuckDB would. */
function answerProfileQueries(sql: string): Promise<QueryResult> {
  const column = /CAST\("([^"]+)" AS VARCHAR\)/.exec(sql)?.[1] ?? /MIN\("([^"]+)"\)/.exec(sql)?.[1] ?? "";
  const values = ROWS.map((row) => (row as Record<string, unknown>)[column]).filter((value) => value !== undefined && value !== null);
  if (sql.includes("AS v, COUNT(*) AS n")) {
    const distinct = [...new Set(values.map((value) => String(value)))].sort();
    return Promise.resolve({ columns: [], rows: distinct.map((v) => ({ v, n: 1 })), totalRows: distinct.length, sql });
  }
  if (sql.includes("MIN(")) {
    const sorted = [...values].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
    return Promise.resolve({
      columns: [],
      rows: [{ lo: sorted[0] ?? null, hi: sorted[sorted.length - 1] ?? null, d: new Set(values.map(String)).size }],
      totalRows: 1,
      sql,
    });
  }
  return Promise.reject(new Error(`unexpected query ${sql}`));
}

function stepResult(totalRows: number, sql = "WITH ..."): QueryResult {
  return { columns: COLUMNS, rows: ROWS.slice(0, Math.min(totalRows, ROWS.length)), totalRows, sql };
}

interface SeedOptions {
  controls?: unknown[];
  upstreamStatus?: DAGNode["status"];
  upstream?: QueryResult | null;
  status?: DAGNode["status"];
  result?: QueryResult | null;
  error?: string;
  downstream?: boolean;
}

function seed({
  controls = [],
  upstreamStatus = "success",
  upstream = upstreamResult(),
  status = "idle",
  result = null,
  error,
  downstream = false,
}: SeedOptions = {}) {
  const nodes: Record<string, DAGNode> = {
    up: { id: "up", type: "sql", config: { query: "select 1", autoRun: false }, inputIds: [], result: upstream, status: upstreamStatus, pageId: "p" },
    f: { id: "f", type: "controls", config: { controls: controls as FilterControl[] }, inputIds: ["up"], result, status, error, pageId: "p" },
  };
  const edges = [{ id: "e1", fromNodeId: "up", toNodeId: "f", toInputIndex: 0 }];
  if (downstream) {
    nodes.down = { id: "down", type: "table", config: {} as DAGNode["config"], inputIds: ["f"], result: stepResult(2), status: "success", pageId: "p" };
    edges.push({ id: "e2", fromNodeId: "f", toNodeId: "down", toInputIndex: 0 });
  }
  dagStoreApi.setState({ nodes, edges });
}

function Body() {
  const node = useDagStore((s) => s.nodes.f);
  return node ? <ControlsNodeBody node={node} /> : null;
}

const FIELD_TEXT = {
  label: t("nodes.controls.fields.label"),
  column: t("nodes.controls.fields.column"),
  widget: t("nodes.controls.fields.widget"),
  allLabel: t("nodes.controls.fields.allLabel"),
  onValue: t("nodes.controls.fields.onValue"),
  caseSensitive: t("nodes.controls.fields.caseSensitive"),
  suffix: t("nodes.controls.fields.suffix"),
};

/** Accessible name of a field of the n-th card in «Configurar»: «Columna (filtro 2)». */
function field(key: keyof typeof FIELD_TEXT, n = 1): string {
  return `${FIELD_TEXT[key]} ${t("nodes.controls.ofFilter", { n })}`;
}

/** The row button of the n-th card in «Configurar»: «2. Lengua · Lista desplegable». */
function cardRow(n: number, label: string, widget: string): HTMLElement {
  return screen.getByRole("button", { name: t("nodes.controls.cardSummary", { n, label, widget }) });
}

const stored = () => (dagStoreApi.getState().nodes.f.config as { controls: FilterControl[] }).controls;

/** The exact SQL the store sends for the filter step when no condition applies: every upstream row. */
const PASS_THROUGH_SQL = `WITH "_node_up" AS (${UPSTREAM_SQL}) SELECT * FROM "_node_up"`;

/** Replaces the store's executeDirty with a spy whose runs finish when the test says so. */
function controlledRuns() {
  const runs: Array<{ controls: FilterControl[]; finish: () => void }> = [];
  const executeDirty = vi.fn(
    (nodeId: string) =>
      new Promise<void>((resolve) => {
        const controls = (dagStoreApi.getState().nodes[nodeId].config as { controls: FilterControl[] }).controls;
        runs.push({
          controls,
          finish: () => {
            dagStoreApi.setState((state) => ({
              nodes: { ...state.nodes, [nodeId]: { ...state.nodes[nodeId], status: "success", result: stepResult(2) } },
            }));
            resolve();
          },
        });
      })
  );
  dagStoreApi.setState({ executeDirty });
  return { executeDirty, runs };
}

const realExecuteDirty = dagStoreApi.getState().executeDirty;
const realUpdateNodeConfig = dagStoreApi.getState().updateNodeConfig;

beforeEach(() => {
  resetColumnProfileCache();
  db.executeQuery.mockReset();
  db.executeQueryLimited.mockReset();
  db.executeQuery.mockImplementation(answerProfileQueries);
  db.executeQueryLimited.mockImplementation((sql: string) => Promise.resolve(stepResult(2, sql)));
  dagStoreApi.setState({ executeDirty: realExecuteDirty, updateNodeConfig: realUpdateNodeConfig });
});

afterEach(() => {
  vi.useRealTimers();
});

async function settle() {
  await act(async () => {
    await Promise.resolve();
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

describe("views", () => {
  it("opens on «Configurar» without filters and on «Usar filtros» with filters", () => {
    seed();
    const { unmount } = render(<Body />);
    expect(screen.getByRole("tab", { name: t("nodes.controls.tabs.configure") })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByText(t("nodes.controls.intro"))).toBeInTheDocument();
    expect(screen.getByRole("button", { name: t("nodes.controls.addFilter") })).toBeInTheDocument();
    unmount();

    seed({ controls: [{ id: "a", type: "dropdown", column: "lengua", widget: "select" }] });
    render(<Body />);
    expect(screen.getByRole("tab", { name: t("nodes.controls.tabs.use") })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("group", { name: t("nodes.controls.bar.label") })).toBeInTheDocument();
    expect(screen.getByRole("tabpanel")).toHaveAttribute("aria-labelledby", screen.getByRole("tab", { selected: true }).id);
  });

  it("moves between views with arrows / Home / End without letting the canvas see the keys", () => {
    seed({ controls: [{ id: "a", type: "dropdown", column: "lengua" }] });
    const canvasKeys = vi.fn();
    window.addEventListener("keydown", canvasKeys);
    render(<Body />);
    const use = screen.getByRole("tab", { name: t("nodes.controls.tabs.use") });
    use.focus();
    fireEvent.keyDown(use, { key: "ArrowRight" });
    const configure = screen.getByRole("tab", { name: t("nodes.controls.tabs.configure") });
    expect(configure).toHaveAttribute("aria-selected", "true");
    expect(configure).toHaveFocus();
    expect(configure).toHaveAttribute("tabindex", "0");
    expect(use).toHaveAttribute("tabindex", "-1");
    fireEvent.keyDown(configure, { key: "Home" });
    expect(use).toHaveFocus();
    fireEvent.keyDown(use, { key: "End" });
    expect(configure).toHaveFocus();
    fireEvent.keyDown(configure, { key: "ArrowLeft" });
    expect(use).toHaveFocus();
    expect(canvasKeys).not.toHaveBeenCalled();
    window.removeEventListener("keydown", canvasKeys);
  });

  it("asks for an upstream step and lists the saved filters read-only when there is none", () => {
    seed({ upstream: null, upstreamStatus: "idle", controls: [{ id: "a", type: "dropdown", column: "lengua", label: "Lengua" }] });
    render(<Body />);
    expect(screen.getByText(t("nodes.controls.connect"))).toBeInTheDocument();
    expect(screen.getByText("Lengua")).toBeInTheDocument();
    expect(screen.queryByRole("tablist")).toBeNull();
    expect(screen.queryByRole("combobox")).toBeNull();
  });
});

describe("Configurar", () => {
  it("adds a filter on the first unused filterable column and focuses its label", async () => {
    seed();
    render(<Body />);
    fireEvent.click(screen.getByRole("button", { name: t("nodes.controls.addFilter") }));
    const [first] = stored();
    expect(first).toEqual({ id: expect.any(String), type: "dropdown", column: "lengua", widget: "select" });
    expect(screen.getByLabelText(field("label"))).toHaveFocus();
    expect(screen.getByLabelText(field("label"))).toHaveAttribute("placeholder", "lengua");

    // The next candidate (anio, INTEGER) has 3 distinct values once its profile is cached → range.
    await waitFor(() => expect(db.executeQuery).toHaveBeenCalledWith(expect.stringContaining('CAST("anio" AS VARCHAR)')));
    await settle();
    fireEvent.click(screen.getByRole("button", { name: t("nodes.controls.addFilter") }));
    expect(stored()[1]).toEqual({ id: expect.any(String), type: "slider", column: "anio", widget: "range" });
  });

  it("offers only filterable columns and explains the excluded ones", () => {
    seed({ controls: [{ id: "a", type: "dropdown", column: "lengua", widget: "select" }] });
    render(<Body />);
    fireEvent.click(screen.getByRole("tab", { name: t("nodes.controls.tabs.configure") }));
    const columnSelect = screen.getByLabelText(field("column")) as HTMLSelectElement;
    const names = Array.from(columnSelect.options).map((option) => option.value);
    expect(names).toEqual(["lengua", "anio", "pct", "activo", "fecha", "momento", "nombre"]);
    expect(screen.getByText(t("nodes.controls.excluded.quote", { columns: 'raro"col' }))).toBeInTheDocument();
    expect(screen.getByText(t("nodes.controls.excluded.type", { columns: "datos" }))).toBeInTheDocument();
    const widgetSelect = screen.getByLabelText(field("widget")) as HTMLSelectElement;
    expect(Array.from(widgetSelect.options).map((option) => option.value)).toEqual(["select", "radio", "checkbox", "toggle", "search"]);
    expect(Array.from(widgetSelect.options).map((option) => option.textContent)).toEqual([
      "Lista desplegable",
      "Opciones",
      "Casillas (varios valores)",
      "Interruptor",
      "Buscar texto",
    ]);
  });

  it("changing the column or the widget clears the value; texts keep the step's SQL", async () => {
    const { executeDirty } = controlledRuns();
    seed({
      controls: [
        { id: "a", type: "dropdown", column: "lengua", widget: "select", value: "Maya", label: "Lengua" },
        { id: "b", type: "text", column: "nombre", widget: "search", value: "san" },
      ],
      status: "success",
      result: stepResult(1),
    });
    render(<Body />);
    fireEvent.click(screen.getByRole("tab", { name: t("nodes.controls.tabs.configure") }));
    // The distinct count of "anio" (the next unused column) is cached by then: 3 values.
    await waitFor(() => expect(db.executeQuery).toHaveBeenCalledWith(expect.stringContaining('CAST("anio" AS VARCHAR)')));
    await settle();
    const card = screen.getAllByRole("listitem")[0];
    fireEvent.change(within(card).getByLabelText(field("column")), { target: { value: "anio" } });
    // Another kind of column: the default widget of the new kind (integer with ≤ 200 values → range).
    expect(stored()[0]).toEqual({ id: "a", type: "slider", column: "anio", widget: "range", label: "Lengua" });
    expect(executeDirty).toHaveBeenCalledTimes(1);

    fireEvent.click(cardRow(2, "nombre", t("nodes.controls.widgets.search")));
    fireEvent.change(within(screen.getAllByRole("listitem")[1]).getByLabelText(field("widget", 2)), { target: { value: "select" } });
    expect(stored()[1]).toEqual({ id: "b", type: "dropdown", column: "nombre", widget: "select" });
  });

  it("a new column of the same kind keeps the widget; another kind gets that kind's default (value cleared)", () => {
    seed({ controls: [{ id: "a", type: "dropdown", column: "lengua", widget: "checkbox", value: ["Maya"] }], status: "success", result: stepResult(1) });
    controlledRuns();
    render(<Body />);
    fireEvent.click(screen.getByRole("tab", { name: t("nodes.controls.tabs.configure") }));
    const column = () => screen.getByLabelText(field("column"));
    fireEvent.change(column(), { target: { value: "nombre" } });
    expect(stored()[0]).toEqual({ id: "a", type: "dropdown", column: "nombre", widget: "checkbox" });
    fireEvent.change(column(), { target: { value: "pct" } });
    expect(stored()[0]).toEqual({ id: "a", type: "slider", column: "pct", widget: "atLeast" });
    fireEvent.change(column(), { target: { value: "activo" } });
    expect(stored()[0]).toEqual({ id: "a", type: "dropdown", column: "activo", widget: "select" });
    fireEvent.change(column(), { target: { value: "fecha" } });
    expect(stored()[0]).toEqual({ id: "a", type: "date", column: "fecha", widget: "dateRange" });
    // DATE and TIMESTAMP are different kinds with the same default.
    fireEvent.change(column(), { target: { value: "momento" } });
    expect(stored()[0]).toEqual({ id: "a", type: "date", column: "momento", widget: "dateRange" });
  });

  it("commits label, allLabel and suffix texts on blur only, without changing the signature", () => {
    seed({ controls: [{ id: "a", type: "dropdown", column: "lengua", widget: "select" }] });
    const update = vi.fn(realUpdateNodeConfig);
    dagStoreApi.setState({ updateNodeConfig: update });
    const { executeDirty } = controlledRuns();
    render(<Body />);
    // The idle step runs once on mount (every row passes); text edits add no run.
    expect(executeDirty).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("tab", { name: t("nodes.controls.tabs.configure") }));
    const label = screen.getByLabelText(field("label"));
    fireEvent.change(label, { target: { value: "L" } });
    fireEvent.change(label, { target: { value: "Lengua" } });
    expect(update).not.toHaveBeenCalled();
    fireEvent.blur(label);
    expect(update).toHaveBeenCalledTimes(1);
    const allLabel = screen.getByLabelText(field("allLabel"));
    fireEvent.change(allLabel, { target: { value: "Todas las lenguas" } });
    fireEvent.keyDown(allLabel, { key: "Enter" });
    expect(stored()[0]).toEqual({ id: "a", type: "dropdown", column: "lengua", widget: "select", label: "Lengua", allLabel: "Todas las lenguas" });
    expect(executeDirty).toHaveBeenCalledTimes(1);
  });

  it("keeps focus on the moved card's button after Subir / Bajar", () => {
    seed({
      controls: [
        { id: "a", type: "dropdown", column: "lengua" },
        { id: "b", type: "text", column: "nombre" },
        { id: "c", type: "slider", column: "pct" },
      ],
    });
    render(<Body />);
    fireEvent.click(screen.getByRole("tab", { name: t("nodes.controls.tabs.configure") }));
    const down = screen.getByRole("button", { name: t("nodes.controls.moveDown", { n: 1 }) });
    down.focus();
    fireEvent.click(down);
    expect(stored().map((control) => control.id)).toEqual(["b", "a", "c"]);
    expect(document.activeElement).toHaveAttribute("data-move-down", "a");
    fireEvent.click(document.activeElement as HTMLElement);
    expect(stored().map((control) => control.id)).toEqual(["b", "c", "a"]);
    expect(document.activeElement).toHaveAttribute("data-move-down", "a");
    expect(document.activeElement).toHaveAttribute("aria-disabled", "true");
    fireEvent.click(document.activeElement as HTMLElement);
    expect(stored().map((control) => control.id)).toEqual(["b", "c", "a"]);
    const up = screen.getByRole("button", { name: t("nodes.controls.moveUp", { n: 3 }) });
    fireEvent.click(up);
    expect(stored().map((control) => control.id)).toEqual(["b", "a", "c"]);
    expect(document.activeElement).toHaveAttribute("data-move-up", "a");
    // Legacy controls were moved untouched (no extras written).
    expect(stored()[0]).toEqual({ id: "b", type: "text", column: "nombre" });
  });
});

describe("Configurar: one card open at a time", () => {
  const THREE = [
    { id: "a", type: "dropdown", column: "lengua", widget: "select", label: "Lengua" },
    { id: "b", type: "text", column: "nombre", widget: "search" },
    { id: "c", type: "slider", column: "pct", widget: "atLeast" },
  ];
  const W = (widget: string) => t(`nodes.controls.widgets.${widget}` as "nodes.controls.widgets.select");

  it("each filter is one row button; the first one opens with the view and opening one closes the others", () => {
    seed({ controls: THREE, status: "success", result: stepResult(1) });
    controlledRuns();
    render(<Body />);
    fireEvent.click(screen.getByRole("tab", { name: t("nodes.controls.tabs.configure") }));
    const first = cardRow(1, "Lengua", W("select"));
    const second = cardRow(2, "nombre", W("search"));
    const third = cardRow(3, "pct", W("atLeast"));
    expect(first).toHaveTextContent("1. Lengua · Lista desplegable");
    expect(first).toHaveAttribute("aria-expanded", "true");
    expect(second).toHaveAttribute("aria-expanded", "false");
    expect(third).toHaveAttribute("aria-expanded", "false");
    for (const row of [first, second, third]) {
      expect(row.tagName).toBe("BUTTON");
      expect(document.getElementById(row.getAttribute("aria-controls") ?? "")).not.toBeNull();
    }
    expect(screen.getByLabelText(field("label", 1))).toBeInTheDocument();
    expect(screen.queryByLabelText(field("label", 2))).toBeNull();
    // Collapsed cards keep «Subir», «Bajar» and «Quitar».
    expect(screen.getByRole("button", { name: t("nodes.controls.moveUp", { n: 2 }) })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: t("nodes.controls.removeFilter", { n: 3 }) })).toBeInTheDocument();

    fireEvent.click(second);
    expect(cardRow(2, "nombre", W("search"))).toHaveAttribute("aria-expanded", "true");
    expect(cardRow(1, "Lengua", W("select"))).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByLabelText(field("label", 1))).toBeNull();
    expect(screen.getByLabelText(field("label", 2))).toBeInTheDocument();
  });

  it("«Agregar filtro» opens the new card and focuses its label; the others close", () => {
    seed({ controls: [THREE[0]], status: "success", result: stepResult(1) });
    controlledRuns();
    render(<Body />);
    fireEvent.click(screen.getByRole("tab", { name: t("nodes.controls.tabs.configure") }));
    fireEvent.click(screen.getByRole("button", { name: t("nodes.controls.addFilter") }));
    expect(stored()).toHaveLength(2);
    expect(screen.getByLabelText(field("label", 2))).toHaveFocus();
    expect(cardRow(1, "Lengua", W("select"))).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByLabelText(field("label", 1))).toBeNull();
  });

  it("after «Quitar» focus goes to the next card's row, else the previous one, else «Agregar filtro»", () => {
    seed({ controls: THREE, status: "success", result: stepResult(1) });
    controlledRuns();
    render(<Body />);
    fireEvent.click(screen.getByRole("tab", { name: t("nodes.controls.tabs.configure") }));
    fireEvent.click(screen.getByRole("button", { name: t("nodes.controls.removeFilter", { n: 1 }) }));
    expect(stored().map((control) => control.id)).toEqual(["b", "c"]);
    expect(cardRow(1, "nombre", W("search"))).toHaveFocus();
    fireEvent.click(screen.getByRole("button", { name: t("nodes.controls.removeFilter", { n: 2 }) }));
    expect(stored().map((control) => control.id)).toEqual(["b"]);
    expect(cardRow(1, "nombre", W("search"))).toHaveFocus();
    fireEvent.click(screen.getByRole("button", { name: t("nodes.controls.removeFilter", { n: 1 }) }));
    expect(stored()).toEqual([]);
    expect(screen.getByRole("button", { name: t("nodes.controls.addFilter") })).toHaveFocus();
  });

  it("«Elegir otra columna» opens that card and focuses its «Columna»", () => {
    seed({
      controls: [THREE[0], { id: "z", type: "dropdown", column: "viejo", widget: "select" }],
      status: "success",
      result: stepResult(1),
    });
    controlledRuns();
    render(<Body />);
    fireEvent.click(screen.getByRole("button", { name: t("nodes.controls.missingColumn.choose") }));
    expect(screen.getByLabelText(field("column", 2))).toHaveFocus();
    expect(cardRow(1, "Lengua", W("select"))).toHaveAttribute("aria-expanded", "false");
  });

  it("does not show the table in «Configurar», only in «Usar filtros»", () => {
    seed({ controls: THREE, status: "success", result: stepResult(2) });
    controlledRuns();
    render(<Body />);
    expect(screen.getByRole("table")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: t("nodes.controls.tabs.configure") }));
    expect(screen.queryByRole("table")).toBeNull();
    fireEvent.click(screen.getByRole("tab", { name: t("nodes.controls.tabs.use") }));
    expect(screen.getByRole("table")).toBeInTheDocument();
  });
});

describe("Configurar: a typed text is never lost", () => {
  function setup(controls: unknown[]) {
    seed({ controls, status: "success", result: stepResult(1) });
    const update = vi.fn(realUpdateNodeConfig);
    dagStoreApi.setState({ updateNodeConfig: update });
    const { executeDirty } = controlledRuns();
    render(<Body />);
    fireEvent.click(screen.getByRole("tab", { name: t("nodes.controls.tabs.configure") }));
    return { update, executeDirty };
  }

  it("the column changes while the label still holds a draft (the select did not take focus): one update keeps both", () => {
    const { update } = setup([{ id: "a", type: "dropdown", column: "lengua", widget: "select" }]);
    fireEvent.change(screen.getByLabelText(field("label")), { target: { value: "Nombre" } });
    fireEvent.change(screen.getByLabelText(field("column")), { target: { value: "nombre" } });
    expect(update).toHaveBeenCalledTimes(1);
    expect(stored()[0]).toEqual({ id: "a", type: "dropdown", column: "nombre", widget: "select", label: "Nombre" });
    // Leaving the field afterwards writes nothing more.
    fireEvent.blur(screen.getByLabelText(field("label")));
    expect(update).toHaveBeenCalledTimes(1);
    expect(screen.getByLabelText(field("label"))).toHaveValue("Nombre");
  });

  it("the label is committed on blur first, then the column changes: the label stays", () => {
    const { update } = setup([{ id: "a", type: "dropdown", column: "lengua", widget: "select" }]);
    const label = screen.getByLabelText(field("label"));
    fireEvent.change(label, { target: { value: "Nombre" } });
    fireEvent.blur(label);
    fireEvent.change(screen.getByLabelText(field("column")), { target: { value: "nombre" } });
    expect(update).toHaveBeenCalledTimes(2);
    expect(stored()[0]).toEqual({ id: "a", type: "dropdown", column: "nombre", widget: "select", label: "Nombre" });
  });

  it("the widget changes while «Texto para “sin filtro”» and the label hold drafts", () => {
    const { update } = setup([{ id: "a", type: "dropdown", column: "lengua", widget: "select" }]);
    fireEvent.change(screen.getByLabelText(field("label")), { target: { value: "Lengua" } });
    fireEvent.change(screen.getByLabelText(field("allLabel")), { target: { value: "Todas" } });
    fireEvent.change(screen.getByLabelText(field("widget")), { target: { value: "radio" } });
    expect(update).toHaveBeenCalledTimes(1);
    expect(stored()[0]).toEqual({ id: "a", type: "dropdown", column: "lengua", widget: "radio", label: "Lengua", allLabel: "Todas" });
  });

  it("the case checkbox changes while the label holds a draft", () => {
    const { update } = setup([{ id: "a", type: "text", column: "nombre", widget: "search", caseInsensitive: true }]);
    fireEvent.change(screen.getByLabelText(field("label")), { target: { value: "Nombre" } });
    fireEvent.click(screen.getByRole("checkbox", { name: field("caseSensitive") }));
    expect(update).toHaveBeenCalledTimes(1);
    expect(stored()[0]).toEqual({ id: "a", type: "text", column: "nombre", widget: "search", label: "Nombre" });
  });

  it("the column changes while the text after the number and the switch value hold drafts", () => {
    const { update } = setup([
      { id: "a", type: "slider", column: "pct", widget: "atLeast" },
      { id: "b", type: "dropdown", column: "lengua", widget: "toggle" },
    ]);
    fireEvent.change(screen.getByLabelText(field("suffix")), { target: { value: "% o más" } });
    fireEvent.change(screen.getByLabelText(field("column")), { target: { value: "anio" } });
    expect(stored()[0]).toMatchObject({ column: "anio", suffix: "% o más" });
    fireEvent.click(cardRow(2, "lengua", t("nodes.controls.widgets.toggle")));
    fireEvent.change(screen.getByLabelText(field("onValue", 2)), { target: { value: "Maya" } });
    fireEvent.change(screen.getByLabelText(field("column", 2)), { target: { value: "nombre" } });
    expect(stored()[1]).toEqual({ id: "b", type: "dropdown", column: "nombre", widget: "toggle", onValue: "Maya" });
    expect(update).toHaveBeenCalledTimes(2);
  });

  it("closing a card commits its pending text", () => {
    const { update } = setup([
      { id: "a", type: "dropdown", column: "lengua", widget: "select" },
      { id: "b", type: "text", column: "nombre", widget: "search" },
    ]);
    fireEvent.change(screen.getByLabelText(field("label")), { target: { value: "Lengua" } });
    fireEvent.click(cardRow(2, "nombre", t("nodes.controls.widgets.search")));
    expect(update).toHaveBeenCalledTimes(1);
    expect(stored()[0]).toEqual({ id: "a", type: "dropdown", column: "lengua", widget: "select", label: "Lengua" });
  });
});

describe("widgets write exactly the stored object the contract specifies", () => {
  it("select: the option exactly as the query returned it; the executor gets \"c\" = 'v'", async () => {
    seed({ controls: [{ id: "a", type: "dropdown", column: "lengua", widget: "select", allLabel: "Todas las lenguas" }] });
    render(<Body />);
    const select = screen.getByLabelText("lengua") as HTMLSelectElement;
    await waitFor(() => expect(select.options.length).toBe(4));
    expect(select.options[0]).toHaveTextContent("Todas las lenguas");
    fireEvent.change(select, { target: { value: "Náhuatl" } });
    expect(stored()[0]).toEqual({ id: "a", type: "dropdown", column: "lengua", widget: "select", allLabel: "Todas las lenguas", value: "Náhuatl" });
    // The idle step ran once on mount with every row; the choice runs after it with its condition.
    expect(db.executeQueryLimited.mock.calls[0][0]).toBe(PASS_THROUGH_SQL);
    await waitFor(() => expect(db.executeQueryLimited).toHaveBeenCalledWith(`${PASS_THROUGH_SQL} WHERE "lengua" = 'Náhuatl'`));
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Mostrando 2 de 10 filas"));

    fireEvent.change(select, { target: { value: "" } });
    expect(stored()[0]).toEqual({ id: "a", type: "dropdown", column: "lengua", widget: "select", allLabel: "Todas las lenguas" });
    expect("value" in stored()[0]).toBe(false);
  });

  it("radio: native radios with the «all» option first", async () => {
    seed({ controls: [{ id: "a", type: "dropdown", column: "lengua", widget: "radio" }] });
    render(<Body />);
    const group = screen.getByRole("group", { name: "lengua" });
    await waitFor(() => expect(within(group).getAllByRole("radio")).toHaveLength(4));
    expect(within(group).getAllByRole("radio")[0]).toBeChecked();
    fireEvent.click(within(group).getByLabelText("Maya"));
    expect(stored()[0]).toEqual({ id: "a", type: "dropdown", column: "lengua", widget: "radio", value: "Maya" });
  });

  it("toggle: a switch that stores \"true\" on a BOOLEAN column and onValue elsewhere", async () => {
    seed({
      controls: [
        { id: "a", type: "dropdown", column: "activo", widget: "toggle", label: "Activo" },
        { id: "b", type: "dropdown", column: "lengua", widget: "toggle", label: "Solo maya", onValue: "Maya" },
        { id: "c", type: "dropdown", column: "nombre", widget: "toggle", label: "Sin valor" },
      ],
    });
    render(<Body />);
    fireEvent.click(screen.getByRole("switch", { name: "Activo" }));
    expect(stored()[0]).toEqual({ id: "a", type: "dropdown", column: "activo", widget: "toggle", label: "Activo", value: "true" });
    fireEvent.click(screen.getByRole("switch", { name: "Solo maya" }));
    expect(stored()[1].value).toBe("Maya");
    expect(screen.getByRole("switch", { name: "Sin valor" })).toBeDisabled();
    expect(screen.getByText(t("nodes.controls.issues.missingOnValue"))).toBeInTheDocument();
    fireEvent.click(screen.getByRole("switch", { name: "Activo" }));
    expect("value" in stored()[0]).toBe(false);
  });

  it("search: trims, commits once after 400 ms, warns about wildcards, Escape clears", async () => {
    vi.useFakeTimers();
    seed({ controls: [{ id: "a", type: "text", column: "nombre", widget: "search" }] });
    const update = vi.fn(realUpdateNodeConfig);
    dagStoreApi.setState({ updateNodeConfig: update });
    controlledRuns();
    render(<Body />);
    const box = screen.getByRole("searchbox", { name: "nombre" });
    expect(screen.getByText(t("nodes.controls.search.caseSensitive"))).toBeInTheDocument();
    fireEvent.change(box, { target: { value: " s" } });
    fireEvent.change(box, { target: { value: " sa" } });
    fireEvent.change(box, { target: { value: " san_ " } });
    expect(screen.getByText(t("nodes.controls.search.wildcards"))).toBeInTheDocument();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(399);
    });
    expect(update).not.toHaveBeenCalled();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1);
    });
    expect(update).toHaveBeenCalledTimes(1);
    expect(stored()[0]).toEqual({ id: "a", type: "text", column: "nombre", widget: "search", value: "san_" });
    fireEvent.blur(box);
    expect(update).toHaveBeenCalledTimes(1);
    const canvasKeys = vi.fn();
    window.addEventListener("keydown", canvasKeys);
    fireEvent.keyDown(box, { key: "Escape" });
    fireEvent.keyDown(box, { key: "Backspace" });
    window.removeEventListener("keydown", canvasKeys);
    expect(canvasKeys).not.toHaveBeenCalled();
    expect(update).toHaveBeenCalledTimes(2);
    expect("value" in stored()[0]).toBe(false);
    expect(box).toHaveValue("");
  });

  it("atLeast / atMost: [n, OPEN_MAX] and a scalar; Enter commits at once, the suffix follows the box", async () => {
    seed({
      controls: [
        { id: "a", type: "slider", column: "pct", widget: "atLeast", label: "Hablantes", suffix: "% de hablantes o más" },
        { id: "b", type: "slider", column: "anio", widget: "atMost" },
      ],
    });
    render(<Body />);
    expect(screen.getByText("% de hablantes o más")).toBeInTheDocument();
    const box = screen.getByRole("spinbutton", { name: "Hablantes" });
    fireEvent.change(box, { target: { value: "1" } });
    fireEvent.keyDown(box, { key: "Enter" });
    expect(stored()[0]).toEqual({
      id: "a",
      type: "slider",
      column: "pct",
      widget: "atLeast",
      label: "Hablantes",
      suffix: "% de hablantes o más",
      value: [1, OPEN_MAX],
    });
    const atMost = screen.getByRole("spinbutton", { name: "anio" });
    fireEvent.change(atMost, { target: { value: "2000" } });
    fireEvent.blur(atMost);
    expect(stored()[1]).toEqual({ id: "b", type: "slider", column: "anio", widget: "atMost", value: 2000 });
    await waitFor(() => expect(db.executeQueryLimited).toHaveBeenCalled());
    const sql = db.executeQueryLimited.mock.calls.at(-1)?.[0] as string;
    expect(sql).toContain(`"pct" BETWEEN 1 AND 1.7976931348623157e+308 AND "anio" <= 2000`);

    // The slider shares the draft; its extent comes from the data; it announces the number and the suffix.
    const pctSlider = await screen.findByRole("slider", { name: t("nodes.controls.slider", { label: "Hablantes" }) });
    expect(pctSlider).toHaveAttribute("aria-valuetext", "1.5 % de hablantes o más");
    const slider = await screen.findByRole("slider", { name: t("nodes.controls.slider", { label: "anio" }) });
    expect(slider).toHaveAttribute("aria-valuetext", "2000");
    expect(slider).toHaveAttribute("min", "1990");
    expect(slider).toHaveAttribute("max", "2025");
    expect(slider).toHaveAttribute("step", "1");
    fireEvent.change(slider, { target: { value: "2010" } });
    expect(slider).toHaveAttribute("aria-valuetext", "2010");
    fireEvent.pointerUp(slider);
    expect(stored()[1].value).toBe(2010);

    fireEvent.change(atMost, { target: { value: "5000" } });
    fireEvent.blur(atMost);
    expect(stored()[1].value).toBe(5000);
    expect(screen.getByText(t("nodes.controls.number.outOfRange", { min: "1990", max: "2025" }))).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: t("nodes.controls.clearValue", { label: "anio" }) }));
    expect("value" in stored()[1]).toBe(false);
  });

  it("range on an integer column with few values: two selects with «Sin límite»; crossed stores nothing", async () => {
    seed({ controls: [{ id: "a", type: "slider", column: "anio", widget: "range", label: "Año" }] });
    render(<Body />);
    const from = await screen.findByRole("combobox", { name: t("nodes.controls.from") });
    const to = screen.getByRole("combobox", { name: t("nodes.controls.to") });
    await waitFor(() => expect((from as HTMLSelectElement).options.length).toBe(4));
    expect((from as HTMLSelectElement).options[0]).toHaveTextContent(t("nodes.controls.noLimit"));
    fireEvent.change(from, { target: { value: "1990" } });
    expect(stored()[0]).toEqual({ id: "a", type: "slider", column: "anio", widget: "range", label: "Año", value: [1990, OPEN_MAX] });
    fireEvent.change(to, { target: { value: "2000" } });
    expect(stored()[0].value).toEqual([1990, 2000]);
    fireEvent.change(from, { target: { value: "2025" } });
    expect("value" in stored()[0]).toBe(false);
    expect(screen.getByText(t("nodes.controls.issues.crossedRange"))).toBeInTheDocument();
    expect(from).toHaveValue("2025");
    fireEvent.change(from, { target: { value: "" } });
    expect(stored()[0].value).toEqual([OPEN_MIN, 2000]);
  });

  it("range on a decimal column: two number boxes", async () => {
    seed({ controls: [{ id: "a", type: "slider", column: "pct", widget: "range" }] });
    render(<Body />);
    const from = screen.getByRole("spinbutton", { name: t("nodes.controls.from") });
    fireEvent.change(from, { target: { value: "1.5" } });
    fireEvent.blur(from);
    expect(stored()[0].value).toEqual([1.5, OPEN_MAX]);
  });

  it("dateRange: YYYY-MM-DD on DATE columns, end of day on TIMESTAMP columns", () => {
    seed({
      controls: [
        { id: "a", type: "date", column: "fecha", widget: "dateRange" },
        { id: "b", type: "date", column: "momento", widget: "dateRange" },
      ],
    });
    render(<Body />);
    const [fromA, fromB] = screen.getAllByLabelText(t("nodes.controls.from"));
    const [toA, toB] = screen.getAllByLabelText(t("nodes.controls.to"));
    fireEvent.change(fromA, { target: { value: "2020-01-01" } });
    fireEvent.change(toA, { target: { value: "2020-12-31" } });
    fireEvent.blur(toA);
    expect(stored()[0]).toEqual({ id: "a", type: "date", column: "fecha", widget: "dateRange", value: ["2020-01-01", "2020-12-31"] });
    fireEvent.change(toB, { target: { value: "2021-06-01" } });
    fireEvent.keyDown(toB, { key: "Enter" });
    expect(stored()[1].value).toEqual(["0001-01-01", "2021-06-01 23:59:59.999999"]);
    fireEvent.change(fromB, { target: { value: "2022-01-01" } });
    fireEvent.blur(fromB);
    expect("value" in stored()[1]).toBe(false);
    expect(screen.getByText(t("nodes.controls.issues.crossedRange"))).toBeInTheDocument();
  });

  // Chrome gives value "" plus validity.badInput for a half-typed number or date; jsdom needs it spelled out.
  function typeHalf(input: HTMLElement) {
    Object.defineProperty(input, "validity", { configurable: true, value: { badInput: true } });
    fireEvent.change(input, { target: { value: "" } });
  }

  it("a half-typed number warns and keeps the last applied filter", () => {
    seed({ controls: [{ id: "a", type: "slider", column: "pct", widget: "atLeast", label: "Hablantes", value: [5, OPEN_MAX] }] });
    render(<Body />);
    const box = screen.getByRole("spinbutton", { name: "Hablantes" });
    typeHalf(box);
    expect(screen.getByRole("alert")).toHaveTextContent(t("nodes.controls.issues.unfinishedNumber"));
    fireEvent.blur(box);
    expect(stored()[0].value).toEqual([5, OPEN_MAX]);
    expect(screen.getByRole("alert")).toHaveTextContent(t("nodes.controls.issues.unfinishedNumber"));
  });

  it("a date without its year warns and does not widen the applied range", () => {
    seed({ controls: [{ id: "a", type: "date", column: "fecha", widget: "dateRange", value: ["2020-01-01", "2020-12-31"] }] });
    render(<Body />);
    const [from] = screen.getAllByLabelText(t("nodes.controls.from"));
    typeHalf(from);
    expect(screen.getByRole("alert")).toHaveTextContent(t("nodes.controls.issues.unfinishedDate"));
    fireEvent.blur(from);
    expect(stored()[0].value).toEqual(["2020-01-01", "2020-12-31"]);
  });
});

describe("search that ignores case", () => {
  it("a search chosen in «Configurar» stores caseInsensitive: true and the executor uses ILIKE", async () => {
    seed({ controls: [{ id: "a", type: "dropdown", column: "nombre", widget: "select" }], status: "success", result: stepResult(3) });
    render(<Body />);
    fireEvent.click(screen.getByRole("tab", { name: t("nodes.controls.tabs.configure") }));
    fireEvent.change(screen.getByLabelText(field("widget")), { target: { value: "search" } });
    expect(stored()[0]).toEqual({ id: "a", type: "text", column: "nombre", widget: "search", caseInsensitive: true });
    const sensitive = screen.getByRole("checkbox", { name: field("caseSensitive") });
    expect(sensitive).not.toBeChecked();
    fireEvent.click(screen.getByRole("tab", { name: t("nodes.controls.tabs.use") }));
    expect(screen.getByText(t("nodes.controls.search.caseInsensitive"))).toBeInTheDocument();
    expect(screen.getByText("No distingue mayúsculas de minúsculas. Los acentos sí cuentan.")).toBeInTheDocument();
    expect(screen.queryByText(t("nodes.controls.search.caseSensitive"))).toBeNull();
    const box = screen.getByRole("searchbox", { name: "nombre" });
    fireEvent.change(box, { target: { value: "SAN" } });
    fireEvent.keyDown(box, { key: "Enter" });
    // Typing never adds or removes the flag.
    expect(stored()[0]).toEqual({ id: "a", type: "text", column: "nombre", widget: "search", caseInsensitive: true, value: "SAN" });
    await waitFor(() => expect(db.executeQueryLimited).toHaveBeenCalledWith(`${PASS_THROUGH_SQL} WHERE "nombre" ILIKE '%SAN%'`));
  });

  it("checking «Distinguir mayúsculas y minúsculas» removes the flag (LIKE) and runs the step once", async () => {
    seed({
      controls: [{ id: "a", type: "text", column: "nombre", widget: "search", caseInsensitive: true, value: "san" }],
      status: "success",
      result: stepResult(1),
    });
    const { executeDirty, runs } = controlledRuns();
    render(<Body />);
    fireEvent.click(screen.getByRole("tab", { name: t("nodes.controls.tabs.configure") }));
    const sensitive = screen.getByRole("checkbox", { name: field("caseSensitive") });
    expect(sensitive).not.toBeChecked();
    fireEvent.click(sensitive);
    expect(stored()[0]).toEqual({ id: "a", type: "text", column: "nombre", widget: "search", value: "san" });
    expect(executeDirty).toHaveBeenCalledTimes(1);
    expect(runs[0].controls[0]).not.toHaveProperty("caseInsensitive");
    expect(screen.getByRole("checkbox", { name: field("caseSensitive") })).toBeChecked();
    fireEvent.click(screen.getByRole("checkbox", { name: field("caseSensitive") }));
    expect(stored()[0]).toEqual({ id: "a", type: "text", column: "nombre", widget: "search", value: "san", caseInsensitive: true });
  });

  it("an old search without the flag keeps LIKE, shows the box checked and the case-sensitive hint", async () => {
    seed({ controls: [{ id: "a", type: "text", column: "nombre", value: "san" }], status: "success", result: stepResult(1) });
    const { executeDirty } = controlledRuns();
    render(<Body />);
    expect(screen.getByText(t("nodes.controls.search.caseSensitive"))).toBeInTheDocument();
    expect(screen.queryByText(t("nodes.controls.search.caseInsensitive"))).toBeNull();
    const box = screen.getByRole("searchbox", { name: "nombre" });
    fireEvent.change(box, { target: { value: "sa" } });
    fireEvent.keyDown(box, { key: "Enter" });
    expect(stored()[0]).toEqual({ id: "a", type: "text", column: "nombre", widget: "search", value: "sa" });
    fireEvent.click(screen.getByRole("tab", { name: t("nodes.controls.tabs.configure") }));
    expect(screen.getByRole("checkbox", { name: field("caseSensitive") })).toBeChecked();
    expect(executeDirty).toHaveBeenCalledTimes(1);
  });
});

describe("checkbox (several values)", () => {
  it("a fieldset of native checkboxes; each change commits at once an IN in the order of the options", async () => {
    seed({ controls: [{ id: "a", type: "dropdown", column: "lengua", widget: "checkbox", label: "Lengua" }] });
    render(<Body />);
    const group = screen.getByRole("group", { name: "Lengua" });
    expect(group.tagName).toBe("FIELDSET");
    await waitFor(() => expect(within(group).getAllByRole("checkbox")).toHaveLength(3));
    expect(within(group).getAllByRole("checkbox").every((box) => !(box as HTMLInputElement).checked)).toBe(true);
    fireEvent.click(within(group).getByLabelText("Zapoteco"));
    expect(stored()[0]).toEqual({ id: "a", type: "dropdown", column: "lengua", widget: "checkbox", label: "Lengua", value: ["Zapoteco"] });
    fireEvent.click(within(group).getByLabelText("Maya"));
    expect(stored()[0].value).toEqual(["Maya", "Zapoteco"]);
    await waitFor(() => expect(db.executeQueryLimited).toHaveBeenCalledWith(`${PASS_THROUGH_SQL} WHERE "lengua" IN ('Maya', 'Zapoteco')`));
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Mostrando 2 de 10 filas"));
    // Up to 8 options: no count line.
    expect(screen.queryByText(tp("nodes.controls.checkbox.selected", 2))).toBeNull();

    fireEvent.click(within(group).getByLabelText("Maya"));
    expect(stored()[0].value).toEqual(["Zapoteco"]);
    fireEvent.click(within(group).getByLabelText("Zapoteco"));
    expect("value" in stored()[0]).toBe(false);
  });

  it("«Quitar» clears the selection in one commit and keeps the focus inside the filter", async () => {
    seed({ controls: [{ id: "a", type: "dropdown", column: "lengua", widget: "checkbox", value: ["Maya", "Náhuatl"] }], status: "success", result: stepResult(2) });
    const update = vi.fn(realUpdateNodeConfig);
    dagStoreApi.setState({ updateNodeConfig: update });
    controlledRuns();
    render(<Body />);
    const clear = screen.getByRole("button", { name: t("nodes.controls.checkbox.clear", { label: "lengua" }) });
    expect(clear).toHaveTextContent(t("nodes.controls.clear"));
    clear.focus();
    fireEvent.click(clear);
    expect(update).toHaveBeenCalledTimes(1);
    expect(stored()[0]).toEqual({ id: "a", type: "dropdown", column: "lengua", widget: "checkbox" });
    expect(document.activeElement).not.toBe(document.body);
    expect(document.activeElement).toHaveAttribute("type", "checkbox");
    expect(screen.queryByRole("button", { name: t("nodes.controls.checkbox.clear", { label: "lengua" }) })).toBeNull();
  });

  it("«Quitar» keeps the focus in the filter when every checked value is missing from data with no options", async () => {
    db.executeQuery.mockImplementation((sql: string) => {
      if (sql.includes("AS v, COUNT(*) AS n")) return Promise.resolve({ columns: [], rows: [], totalRows: 0, sql });
      return Promise.resolve({ columns: [], rows: [{ lo: null, hi: null, d: 0 }], totalRows: 1, sql });
    });
    seed({ controls: [{ id: "a", type: "dropdown", column: "lengua", widget: "checkbox", value: ["X"] }], status: "success", result: stepResult(2) });
    controlledRuns();
    render(<Body />);
    await settle();
    expect(screen.getAllByRole("checkbox")).toHaveLength(1);
    const clear = screen.getByRole("button", { name: t("nodes.controls.checkbox.clear", { label: "lengua" }) });
    clear.focus();
    fireEvent.click(clear);
    expect(stored()[0]).toEqual({ id: "a", type: "dropdown", column: "lengua", widget: "checkbox" });
    expect(screen.queryAllByRole("checkbox")).toHaveLength(0);
    expect(document.activeElement).not.toBe(document.body);
    expect(document.activeElement?.tagName).toBe("FIELDSET");
    expect(document.activeElement).toHaveAccessibleName("lengua");
  });

  it("with more than 8 options: the same list in a scroll box and «{n} seleccionados»", async () => {
    const values = Array.from({ length: 9 }, (_, i) => `L${i}`);
    db.executeQuery.mockImplementation((sql: string) => {
      if (sql.includes("AS v, COUNT(*) AS n")) {
        return Promise.resolve({ columns: [], rows: values.map((v) => ({ v, n: 1 })), totalRows: values.length, sql });
      }
      return Promise.resolve({ columns: [], rows: [{ lo: "L0", hi: "L8", d: values.length }], totalRows: 1, sql });
    });
    seed({ controls: [{ id: "a", type: "dropdown", column: "lengua", widget: "checkbox", value: ["L1", "L3"] }], status: "success", result: stepResult(2) });
    controlledRuns();
    render(<Body />);
    const group = screen.getByRole("group", { name: "lengua" });
    await waitFor(() => expect(within(group).getAllByRole("checkbox")).toHaveLength(9));
    expect(group.querySelector("[data-checkbox-scroll]")).not.toBeNull();
    expect(screen.getByText("2 seleccionados")).toBeInTheDocument();
    fireEvent.click(within(group).getByLabelText("L0"));
    expect(stored()[0].value).toEqual(["L0", "L1", "L3"]);
    expect(screen.getByText(tp("nodes.controls.checkbox.selected", 3))).toBeInTheDocument();
  });

  it("shows booleans as «Sí» / «No», marks a stored value missing from the data, and cuts lists at 500", async () => {
    seed({
      controls: [
        { id: "a", type: "dropdown", column: "activo", widget: "checkbox" },
        { id: "b", type: "dropdown", column: "lengua", widget: "checkbox", value: ["Otomí", "Maya"] },
      ],
      status: "success",
      result: stepResult(2),
    });
    controlledRuns();
    render(<Body />);
    const activo = screen.getByRole("group", { name: "activo" });
    await waitFor(() => expect(within(activo).getAllByRole("checkbox")).toHaveLength(2));
    fireEvent.click(within(activo).getByLabelText(t("nodes.controls.yes")));
    expect(stored()[0].value).toEqual(["true"]);
    const lengua = screen.getByRole("group", { name: "lengua" });
    const missing = await within(lengua).findByLabelText(t("nodes.controls.notInData", { value: "Otomí" }));
    expect(missing).toBeChecked();
    expect(within(lengua).getByLabelText("Maya")).toBeChecked();
    // Unchecking the missing value keeps the others.
    fireEvent.click(missing);
    expect(stored()[1].value).toEqual(["Maya"]);
  });

  it("cuts long lists at 500 with the same note as the list", async () => {
    db.executeQuery.mockImplementation((sql: string) => {
      if (sql.includes("AS v, COUNT(*) AS n")) {
        return Promise.resolve({ columns: [], rows: Array.from({ length: 501 }, (_, i) => ({ v: `v${String(i).padStart(3, "0")}`, n: 1 })), totalRows: 501, sql });
      }
      return Promise.resolve({ columns: [], rows: [{ lo: "a", hi: "z", d: 812 }], totalRows: 1, sql });
    });
    seed({ controls: [{ id: "a", type: "dropdown", column: "lengua", widget: "checkbox" }], status: "success", result: stepResult(2) });
    controlledRuns();
    render(<Body />);
    await screen.findByText(t("nodes.controls.options.truncated", { shown: 500, total: 812 }));
    expect(within(screen.getByRole("group", { name: "lengua" })).getAllByRole("checkbox")).toHaveLength(500);
  });

  it("an old list saved with several values shows as checkboxes whatever its widget says", async () => {
    seed({ controls: [{ id: "a", type: "dropdown", column: "lengua", widget: "select", value: ["Maya"] }], status: "success", result: stepResult(1) });
    controlledRuns();
    render(<Body />);
    expect(screen.queryByRole("combobox", { name: "lengua" })).toBeNull();
    const group = screen.getByRole("group", { name: "lengua" });
    await waitFor(() => expect(within(group).getAllByRole("checkbox")).toHaveLength(3));
    expect(within(group).getByLabelText("Maya")).toBeChecked();
    fireEvent.click(screen.getByRole("tab", { name: t("nodes.controls.tabs.configure") }));
    expect(screen.getByLabelText(field("widget"))).toHaveValue("checkbox");
  });

  it("«Casillas (varios valores)» can be chosen in «Configurar»", () => {
    seed({ controls: [{ id: "a", type: "dropdown", column: "lengua", widget: "select", value: "Maya" }], status: "success", result: stepResult(1) });
    controlledRuns();
    render(<Body />);
    fireEvent.click(screen.getByRole("tab", { name: t("nodes.controls.tabs.configure") }));
    fireEvent.change(screen.getByLabelText(field("widget")), { target: { value: "checkbox" } });
    expect(stored()[0]).toEqual({ id: "a", type: "dropdown", column: "lengua", widget: "checkbox" });
  });
});

describe("runs", () => {
  it("keeps at most one run in flight and runs once more with the newest config", async () => {
    vi.useFakeTimers();
    seed({ controls: [{ id: "a", type: "text", column: "nombre", widget: "search" }], downstream: true });
    const { executeDirty, runs } = controlledRuns();
    render(<Body />);
    // The idle step runs once on mount with no filter value (every row passes).
    expect(executeDirty).toHaveBeenCalledTimes(1);
    expect(runs[0].controls).toEqual([{ id: "a", type: "text", column: "nombre", widget: "search" }]);
    await act(async () => {
      runs[0].finish();
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(screen.getByRole("status")).toHaveTextContent(tp("nodes.controls.status.noneActive", 10));

    const box = screen.getByRole("searchbox", { name: "nombre" });
    fireEvent.change(box, { target: { value: "s" } });
    fireEvent.keyDown(box, { key: "Enter" });
    expect(executeDirty).toHaveBeenCalledTimes(2);
    // The commit emptied the step and the step after it.
    expect(dagStoreApi.getState().nodes.down.result).toBeNull();
    expect(screen.getByRole("status")).toHaveTextContent(t("nodes.controls.status.applying"));

    fireEvent.change(box, { target: { value: "sa" } });
    fireEvent.keyDown(box, { key: "Enter" });
    fireEvent.change(box, { target: { value: "san" } });
    fireEvent.keyDown(box, { key: "Enter" });
    expect(executeDirty).toHaveBeenCalledTimes(2);

    await act(async () => {
      runs[1].finish();
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(executeDirty).toHaveBeenCalledTimes(3);
    expect(runs[2].controls[0].value).toBe("san");
    await act(async () => {
      runs[2].finish();
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(executeDirty).toHaveBeenCalledTimes(3);
    expect(screen.getByRole("status")).toHaveTextContent("Mostrando 2 de 10 filas");
  });

  it("clearing the last value runs the step: it and the steps after it show every row", async () => {
    seed({
      controls: [{ id: "a", type: "dropdown", column: "lengua", widget: "select", value: "Maya" }],
      status: "success",
      result: stepResult(1),
      downstream: true,
    });
    const executeDirty = vi.fn(realExecuteDirty);
    dagStoreApi.setState({ executeDirty });
    render(<Body />);
    expect(screen.getByRole("status")).toHaveTextContent("Mostrando 1 de 10 filas");
    fireEvent.click(screen.getByRole("button", { name: t("nodes.controls.clearAll") }));
    expect(stored()).toEqual([{ id: "a", type: "dropdown", column: "lengua", widget: "select" }]);
    expect(executeDirty).toHaveBeenCalledTimes(1);
    expect(executeDirty).toHaveBeenCalledWith("f");
    await waitFor(() => expect(dagStoreApi.getState().nodes.down.status).toBe("success"));
    // The filter step's own SQL has no condition at all.
    expect(db.executeQueryLimited).toHaveBeenCalledWith(PASS_THROUGH_SQL);
    expect(db.executeQueryLimited.mock.calls.some(([sql]) => String(sql).includes("WHERE"))).toBe(false);
    expect(dagStoreApi.getState().nodes.f.status).toBe("success");
    expect(dagStoreApi.getState().nodes.f.result).not.toBeNull();
    expect(dagStoreApi.getState().nodes.down.result).not.toBeNull();
    expect(screen.getByRole("status")).toHaveTextContent(tp("nodes.controls.status.noneActive", 10));
    expect(screen.getByRole("status")).toHaveTextContent("Ningún filtro tiene valor: pasan las 10 filas.");
    expect(screen.queryByText(t("nodes.controls.inputRowsPending"))).toBeNull();
    expect(screen.getByRole("table")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: t("nodes.controls.clearAll") })).toBeNull();
    await settle();
    expect(executeDirty).toHaveBeenCalledTimes(1);
  });

  it("with no filters at all it runs once on mount and says every row passes", async () => {
    seed({ downstream: true });
    const executeDirty = vi.fn(realExecuteDirty);
    dagStoreApi.setState({ executeDirty });
    render(<Body />);
    expect(executeDirty).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent(tp("nodes.controls.status.noFilters", 10)));
    expect(screen.getByRole("status")).toHaveTextContent("Todavía no hay filtros: pasan las 10 filas.");
    expect(db.executeQueryLimited).toHaveBeenCalledWith(PASS_THROUGH_SQL);
    await waitFor(() => expect(dagStoreApi.getState().nodes.down.status).toBe("success"));
    await settle();
    expect(executeDirty).toHaveBeenCalledTimes(1);
  });

  it("adding a first, still empty filter in «Configurar» does not leave the step empty", async () => {
    seed({ status: "success", result: stepResult(10), downstream: true });
    const { executeDirty, runs } = controlledRuns();
    render(<Body />);
    expect(executeDirty).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: t("nodes.controls.addFilter") }));
    expect(stored()).toHaveLength(1);
    expect(executeDirty).toHaveBeenCalledTimes(1);
    expect(runs[0].controls).toEqual(stored());
    await act(async () => {
      runs[0].finish();
      await Promise.resolve();
    });
    expect(dagStoreApi.getState().nodes.f.result).not.toBeNull();
    expect(screen.getByRole("status")).toHaveTextContent(tp("nodes.controls.status.noneActive", 10));
    await settle();
    expect(executeDirty).toHaveBeenCalledTimes(1);
  });

  it("says every row passes even when the row count is unknown", () => {
    seed({ controls: [{ id: "a", type: "dropdown", column: "lengua" }], status: "success", result: stepResult(3), upstream: { ...upstreamResult(), totalRows: 0 } });
    const first = render(<Body />);
    expect(screen.getByRole("status")).toHaveTextContent(t("nodes.controls.status.noneActiveUnknown"));
    first.unmount();
    seed({ status: "success", result: stepResult(3), upstream: { ...upstreamResult(), totalRows: 0 } });
    render(<Body />);
    expect(screen.getByRole("status")).toHaveTextContent(t("nodes.controls.status.noFiltersUnknown"));
  });

  it("«Quitar filtros» clears every value in one config update", () => {
    seed({
      controls: [
        { id: "a", type: "dropdown", column: "lengua", widget: "select", value: "Maya" },
        { id: "b", type: "slider", column: "anio", value: [1990, 2000] },
        { id: "c", type: "text", column: "nombre", widget: "search" },
      ],
      status: "success",
      result: stepResult(1),
    });
    const update = vi.fn(realUpdateNodeConfig);
    dagStoreApi.setState({ updateNodeConfig: update });
    controlledRuns();
    render(<Body />);
    fireEvent.click(screen.getByRole("button", { name: t("nodes.controls.clearAll") }));
    expect(update).toHaveBeenCalledTimes(1);
    expect(stored()).toEqual([
      { id: "a", type: "dropdown", column: "lengua", widget: "select" },
      { id: "b", type: "slider", column: "anio", widget: "range" },
      { id: "c", type: "text", column: "nombre", widget: "search" },
    ]);
  });

  it("runs once on mount when the step is idle, with or without a filter value, never when it is in error or done", async () => {
    let harness = controlledRuns();
    seed({ controls: [{ id: "a", type: "dropdown", column: "lengua", value: "Maya" }] });
    const first = render(<Body />);
    await settle();
    expect(harness.executeDirty).toHaveBeenCalledTimes(1);
    first.unmount();

    harness = controlledRuns();
    seed({ controls: [{ id: "a", type: "dropdown", column: "lengua" }] });
    const inactive = render(<Body />);
    await settle();
    expect(harness.executeDirty).toHaveBeenCalledTimes(1);
    expect(harness.runs[0].controls).toEqual([{ id: "a", type: "dropdown", column: "lengua" }]);
    inactive.unmount();

    harness = controlledRuns();
    seed({ controls: [{ id: "a", type: "dropdown", column: "lengua", value: "Maya" }], status: "error", error: "Error: boom" });
    const second = render(<Body />);
    await settle();
    expect(harness.executeDirty).not.toHaveBeenCalled();
    expect(screen.getByRole("status")).toHaveTextContent(t("nodes.status.seeError"));
    second.unmount();

    harness = controlledRuns();
    seed({ controls: [{ id: "a", type: "dropdown", column: "lengua", value: "Maya" }], status: "success", result: stepResult(1) });
    render(<Body />);
    await settle();
    expect(harness.executeDirty).not.toHaveBeenCalled();
  });

  it("never runs while the upstream step is not successful, and runs once when it succeeds", async () => {
    const { executeDirty } = controlledRuns();
    seed({ controls: [{ id: "a", type: "dropdown", column: "lengua", value: "Maya" }], upstreamStatus: "running" });
    render(<Body />);
    await settle();
    expect(executeDirty).not.toHaveBeenCalled();
    act(() => {
      dagStoreApi.setState((state) => ({ nodes: { ...state.nodes, up: { ...state.nodes.up, status: "success" } } }));
    });
    await settle();
    expect(executeDirty).toHaveBeenCalledTimes(1);
  });

  it("shows «Filtros aplicados.» when a row count is unknown", () => {
    seed({
      controls: [{ id: "a", type: "dropdown", column: "lengua", value: "Maya" }],
      status: "success",
      result: { ...stepResult(1), totalRows: 0 },
    });
    render(<Body />);
    expect(screen.getByRole("status")).toHaveTextContent(t("nodes.controls.status.applied"));
  });
});

describe("old, AI-made and broken controls", () => {
  it("renders a legacy slider range and writes the widget only when edited", async () => {
    seed({ controls: [{ id: "a", type: "slider", column: "pct", value: [1, 5], min: 0, max: 100 }], status: "success", result: stepResult(2) });
    controlledRuns();
    render(<Body />);
    expect(screen.getByRole("spinbutton", { name: t("nodes.controls.from") })).toHaveValue(1);
    expect(screen.getByRole("spinbutton", { name: t("nodes.controls.to") })).toHaveValue(5);
    await settle();
    expect(stored()).toEqual([{ id: "a", type: "slider", column: "pct", value: [1, 5], min: 0, max: 100 }]);
    const to = screen.getByRole("spinbutton", { name: t("nodes.controls.to") });
    fireEvent.change(to, { target: { value: "6" } });
    fireEvent.blur(to);
    expect(stored()).toEqual([{ id: "a", type: "slider", column: "pct", value: [1, 6], min: 0, max: 100, widget: "range" }]);
  });

  it("works with controls made by the AI assistant", async () => {
    const plan = normalizeAIGraphPlan(
      { nodes: [{ id: "f", type: "controls", config: { controls: [{ id: "x", type: "dropdown", column: "lengua", options: ["a"] }] } }] },
      []
    );
    const controls = (plan?.nodes[0].config as { controls: FilterControl[] }).controls;
    expect("value" in controls[0]).toBe(true);
    seed({ controls });
    render(<Body />);
    const select = screen.getByLabelText("lengua") as HTMLSelectElement;
    await waitFor(() => expect(select.options.length).toBe(4));
    expect(select).toHaveValue("");
    fireEvent.change(select, { target: { value: "Maya" } });
    expect(stored()[0]).toEqual({ id: "x", type: "dropdown", column: "lengua", options: ["a"], widget: "select", value: "Maya" });
  });

  it("explains a column that no longer exists and offers to choose another one", () => {
    seed({ controls: [{ id: "a", type: "dropdown", column: "viejo", widget: "select", value: "x" }] });
    controlledRuns();
    render(<Body />);
    expect(screen.getByText(t("nodes.controls.missingColumn.message", { column: "viejo" }))).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: t("nodes.controls.missingColumn.choose") }));
    expect(screen.getByRole("tab", { name: t("nodes.controls.tabs.configure") })).toHaveAttribute("aria-selected", "true");
    const column = screen.getByLabelText(field("column"));
    expect(column).toHaveFocus();
    expect(column).toHaveValue("viejo");
    expect(screen.getByRole("option", { name: t("nodes.controls.columnUnavailable", { column: "viejo" }) })).toBeInTheDocument();
    // Not changed automatically.
    expect(stored()).toEqual([{ id: "a", type: "dropdown", column: "viejo", widget: "select", value: "x" }]);
  });

  it("shows an unknown control type read-only with a remove button", () => {
    seed({ controls: [{ id: "a", type: "checkbox", column: "lengua" }, { id: "b", type: "text", column: "nombre" }] });
    render(<Body />);
    expect(screen.getByText(t("nodes.controls.unsupportedType"))).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: t("nodes.controls.removeFilter", { n: 1 }) }));
    expect(stored()).toEqual([{ id: "b", type: "text", column: "nombre" }]);
    expect(screen.getByRole("tab", { name: t("nodes.controls.tabs.use") })).toHaveFocus();
  });
});

describe("options", () => {
  it("cuts long lists at 500 and says how many there are", async () => {
    db.executeQuery.mockImplementation((sql: string) => {
      if (sql.includes("AS v, COUNT(*) AS n")) {
        expect(sql).toBe(`SELECT CAST("lengua" AS VARCHAR) AS v, COUNT(*) AS n FROM (${UPSTREAM_SQL}) AS _s WHERE "lengua" IS NOT NULL GROUP BY 1 ORDER BY 1 LIMIT 501`);
        return Promise.resolve({ columns: [], rows: Array.from({ length: 501 }, (_, i) => ({ v: `v${String(i).padStart(3, "0")}`, n: 1 })), totalRows: 501, sql });
      }
      return Promise.resolve({ columns: [], rows: [{ lo: "a", hi: "z", d: 812 }], totalRows: 1, sql });
    });
    seed({ controls: [{ id: "a", type: "dropdown", column: "lengua", widget: "select", value: "zzz" }] });
    render(<Body />);
    await screen.findByText(t("nodes.controls.options.truncated", { shown: 500, total: 812 }));
    const select = screen.getByLabelText("lengua") as HTMLSelectElement;
    expect(select.options).toHaveLength(502);
    expect(select).toHaveValue("zzz");
    expect((screen.getByRole("option", { name: t("nodes.controls.notInData", { value: "zzz" }) }) as HTMLOptionElement).selected).toBe(true);
  });

  it("falls back to the preview rows when the query fails", async () => {
    db.executeQuery.mockRejectedValue(new Error("offline"));
    seed({ controls: [{ id: "a", type: "dropdown", column: "lengua", widget: "select" }] });
    render(<Body />);
    await screen.findByText(t("nodes.controls.options.sample", { count: 3 }));
    const select = screen.getByLabelText("lengua") as HTMLSelectElement;
    expect(Array.from(select.options).map((option) => option.value)).toEqual(["", "Maya", "Náhuatl", "Zapoteco"]);
  });

  it("shows booleans as «Sí» / «No» while storing \"true\" / \"false\"", async () => {
    seed({ controls: [{ id: "a", type: "dropdown", column: "activo", widget: "select" }] });
    render(<Body />);
    const select = screen.getByLabelText("activo") as HTMLSelectElement;
    await waitFor(() => expect(select.options.length).toBe(3));
    expect(screen.getByRole("option", { name: t("nodes.controls.yes") })).toHaveValue("true");
    fireEvent.change(select, { target: { value: "false" } });
    expect(stored()[0].value).toBe("false");
  });
});

describe("drafts", () => {
  it("flushes a pending draft when the view changes, and runs it after the run in flight", async () => {
    seed({ controls: [{ id: "a", type: "slider", column: "pct", widget: "atLeast" }], status: "idle" });
    const { executeDirty, runs } = controlledRuns();
    render(<Body />);
    // Mount run with no value (every row passes) is in flight.
    expect(executeDirty).toHaveBeenCalledTimes(1);
    fireEvent.change(screen.getByRole("spinbutton", { name: "pct" }), { target: { value: "2" } });
    expect(stored()[0]).toEqual({ id: "a", type: "slider", column: "pct", widget: "atLeast" });
    fireEvent.click(screen.getByRole("tab", { name: t("nodes.controls.tabs.configure") }));
    expect(stored()[0].value).toEqual([2, OPEN_MAX]);
    expect(executeDirty).toHaveBeenCalledTimes(1);
    await act(async () => {
      runs[0].finish();
      await Promise.resolve();
    });
    expect(executeDirty).toHaveBeenCalledTimes(2);
    expect(runs[1].controls[0].value).toEqual([2, OPEN_MAX]);
  });
});

describe("review fixes", () => {
  it("when the filters are cleared during a run, the cleared config runs last (every row passes)", async () => {
    seed({
      controls: [{ id: "a", type: "dropdown", column: "lengua", widget: "select", value: "Maya" }],
      status: "success",
      result: stepResult(1),
      downstream: true,
    });
    const { executeDirty, runs } = controlledRuns();
    render(<Body />);
    fireEvent.change(screen.getByLabelText("lengua"), { target: { value: "Zapoteco" } });
    expect(executeDirty).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: t("nodes.controls.clearAll") }));
    expect(executeDirty).toHaveBeenCalledTimes(1);
    await act(async () => {
      // The Zapoteco run lands; the newest (cleared) config must run after it.
      runs[0].finish();
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(executeDirty).toHaveBeenCalledTimes(2);
    expect(runs[1].controls).toEqual([{ id: "a", type: "dropdown", column: "lengua", widget: "select" }]);
    expect(screen.getByRole("status")).toHaveTextContent(t("nodes.controls.status.applying"));
    await act(async () => {
      runs[1].finish();
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(executeDirty).toHaveBeenCalledTimes(2);
    expect(stored()).toEqual([{ id: "a", type: "dropdown", column: "lengua", widget: "select" }]);
    expect(dagStoreApi.getState().nodes.f.status).toBe("success");
    expect(dagStoreApi.getState().nodes.f.result).not.toBeNull();
    expect(screen.getByRole("status")).toHaveTextContent(tp("nodes.controls.status.noneActive", 10));
    await settle();
    expect(executeDirty).toHaveBeenCalledTimes(2);
  });

  it("shows an empty widget for an unusable old value, and editing it writes the canonical form", async () => {
    seed({
      controls: [
        { id: "a", type: "text", column: "nombre", value: "   " },
        { id: "b", type: "slider", column: "pct", value: [5, ""] },
      ],
      status: "success",
      result: stepResult(3),
    });
    const { executeDirty } = controlledRuns();
    render(<Body />);
    expect(screen.getByRole("status")).toHaveTextContent(tp("nodes.controls.status.noneActive", 10));
    expect(screen.queryByRole("button", { name: t("nodes.controls.clearAll") })).toBeNull();
    const box = screen.getByRole("searchbox", { name: "nombre" });
    expect(box).toHaveValue("");
    expect(screen.getByRole("spinbutton", { name: t("nodes.controls.from") })).toHaveValue(null);
    expect(screen.getByRole("spinbutton", { name: t("nodes.controls.to") })).toHaveValue(null);
    fireEvent.change(box, { target: { value: "san" } });
    fireEvent.keyDown(box, { key: "Enter" });
    expect(stored()[0]).toEqual({ id: "a", type: "text", column: "nombre", widget: "search", value: "san" });
    const from = screen.getByRole("spinbutton", { name: t("nodes.controls.from") });
    fireEvent.change(from, { target: { value: "2" } });
    fireEvent.blur(from);
    expect(stored()[1]).toEqual({ id: "b", type: "slider", column: "pct", widget: "range", value: [2, OPEN_MAX] });
    expect(executeDirty).toHaveBeenCalled();
  });

  it("gives every field in «Configurar» a name that says which filter it belongs to", () => {
    seed({
      controls: [
        { id: "a", type: "dropdown", column: "lengua", widget: "select" },
        { id: "b", type: "dropdown", column: "nombre", widget: "select" },
      ],
    });
    render(<Body />);
    fireEvent.click(screen.getByRole("tab", { name: t("nodes.controls.tabs.configure") }));
    for (const n of [1, 2]) {
      // The first card is open when the view opens; open the second one.
      if (n === 2) fireEvent.click(cardRow(2, "nombre", t("nodes.controls.widgets.select")));
      for (const key of ["label", "column", "widget", "allLabel"] as const) {
        expect(screen.getByLabelText(field(key, n))).toBeInTheDocument();
      }
    }
    expect(screen.getByLabelText(field("column", 2))).toHaveValue("nombre");
  });

  it("offers «Sí» / «No» as the switch value of a BOOLEAN column, never free text", () => {
    seed({ controls: [{ id: "a", type: "dropdown", column: "activo", widget: "toggle", value: "true" }], status: "success", result: stepResult(1) });
    controlledRuns();
    render(<Body />);
    fireEvent.click(screen.getByRole("tab", { name: t("nodes.controls.tabs.configure") }));
    const onValue = screen.getByLabelText(field("onValue")) as HTMLSelectElement;
    expect(onValue.tagName).toBe("SELECT");
    expect(Array.from(onValue.options).map((option) => [option.value, option.textContent])).toEqual([
      ["true", t("nodes.controls.yes")],
      ["false", t("nodes.controls.no")],
    ]);
    expect(onValue).toHaveValue("true");
    fireEvent.change(onValue, { target: { value: "false" } });
    expect(stored()[0]).toEqual({ id: "a", type: "dropdown", column: "activo", widget: "toggle", onValue: "false", value: "false" });
  });

  it("drops a text onValue when the switch moves to a BOOLEAN column", () => {
    seed({ controls: [{ id: "a", type: "dropdown", column: "lengua", widget: "toggle", onValue: "Maya", label: "Solo maya" }] });
    render(<Body />);
    fireEvent.click(screen.getByRole("tab", { name: t("nodes.controls.tabs.configure") }));
    fireEvent.change(screen.getByLabelText(field("column")), { target: { value: "activo" } });
    // Another kind of column: the default widget for BOOLEAN, and no text switch value left behind.
    expect(stored()[0]).toEqual({ id: "a", type: "dropdown", column: "activo", widget: "select", label: "Solo maya" });
    fireEvent.change(screen.getByLabelText(field("widget")), { target: { value: "toggle" } });
    expect(stored()[0]).toEqual({ id: "a", type: "dropdown", column: "activo", widget: "toggle", label: "Solo maya" });
    fireEvent.click(screen.getByRole("tab", { name: t("nodes.controls.tabs.use") }));
    fireEvent.click(screen.getByRole("switch", { name: "Solo maya" }));
    expect(stored()[0].value).toBe("true");
  });

  it("keeps the trailing space of a search while typing on after the pause", async () => {
    vi.useFakeTimers();
    seed({ controls: [{ id: "a", type: "text", column: "nombre", widget: "search" }] });
    controlledRuns();
    render(<Body />);
    const box = screen.getByRole("searchbox", { name: "nombre" });
    fireEvent.change(box, { target: { value: "San " } });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(400);
    });
    expect(stored()[0].value).toBe("San");
    expect(box).toHaveValue("San ");
    fireEvent.change(box, { target: { value: "San Juan" } });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(400);
    });
    expect(stored()[0].value).toBe("San Juan");
  });

  it("keeps «1.0» in a number box after the pause, so typing on gives 1.05", async () => {
    vi.useFakeTimers();
    seed({ controls: [{ id: "a", type: "slider", column: "pct", widget: "atMost" }] });
    controlledRuns();
    render(<Body />);
    const box = screen.getByRole("spinbutton", { name: "pct" });
    fireEvent.change(box, { target: { value: "1.0" } });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(600);
    });
    expect(stored()[0].value).toBe(1);
    expect(box).toHaveValue(1);
    expect((box as HTMLInputElement).value).toBe("1.0");
    fireEvent.change(box, { target: { value: "1.05" } });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(600);
    });
    expect(stored()[0].value).toBe(1.05);
  });

  it("number box commits once after 600 ms; the slider after 300 ms or at once on keyup", async () => {
    seed({ controls: [{ id: "a", type: "slider", column: "anio", widget: "atMost" }] });
    const update = vi.fn(realUpdateNodeConfig);
    dagStoreApi.setState({ updateNodeConfig: update });
    controlledRuns();
    render(<Body />);
    const slider = await screen.findByRole("slider", { name: t("nodes.controls.slider", { label: "anio" }) });
    vi.useFakeTimers();
    const box = screen.getByRole("spinbutton", { name: "anio" });
    fireEvent.change(box, { target: { value: "2" } });
    fireEvent.change(box, { target: { value: "20" } });
    fireEvent.change(box, { target: { value: "2000" } });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(599);
    });
    expect(update).not.toHaveBeenCalled();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1);
    });
    expect(update).toHaveBeenCalledTimes(1);
    expect(stored()[0].value).toBe(2000);

    fireEvent.change(slider, { target: { value: "2010" } });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(299);
    });
    expect(update).toHaveBeenCalledTimes(1);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1);
    });
    expect(update).toHaveBeenCalledTimes(2);
    expect(stored()[0].value).toBe(2010);

    fireEvent.change(slider, { target: { value: "2020" } });
    fireEvent.keyUp(slider, { key: "ArrowRight" });
    expect(update).toHaveBeenCalledTimes(3);
    expect(stored()[0].value).toBe(2020);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000);
    });
    expect(update).toHaveBeenCalledTimes(3);
  });

  it("«Quitar» on a number filter moves focus to its number box instead of losing it", () => {
    seed({ controls: [{ id: "a", type: "slider", column: "pct", widget: "atLeast", value: [2, OPEN_MAX] }], status: "success", result: stepResult(1) });
    controlledRuns();
    render(<Body />);
    const clear = screen.getByRole("button", { name: t("nodes.controls.clearValue", { label: "pct" }) });
    clear.focus();
    fireEvent.click(clear);
    expect("value" in stored()[0]).toBe(false);
    expect(screen.getByRole("spinbutton", { name: "pct" })).toHaveFocus();
  });

  it("announces inline errors as they appear", () => {
    seed({ controls: [{ id: "a", type: "slider", column: "pct", widget: "range" }] });
    controlledRuns();
    render(<Body />);
    const from = screen.getByRole("spinbutton", { name: t("nodes.controls.from") });
    const to = screen.getByRole("spinbutton", { name: t("nodes.controls.to") });
    fireEvent.change(from, { target: { value: "5" } });
    fireEvent.change(to, { target: { value: "1" } });
    fireEvent.blur(to);
    expect(screen.getByRole("alert")).toHaveTextContent(t("nodes.controls.issues.crossedRange"));
  });

  it("uses number boxes instead of selects when an integer option cannot be stored exactly", async () => {
    db.executeQuery.mockImplementation((sql: string) => {
      if (sql.includes("AS v, COUNT(*) AS n")) {
        return Promise.resolve({ columns: [], rows: [{ v: "9007199254740993", n: 1 }, { v: "9007199254740995", n: 1 }], totalRows: 2, sql });
      }
      return Promise.resolve({ columns: [], rows: [{ lo: "9007199254740993", hi: "9007199254740995", d: 2 }], totalRows: 1, sql });
    });
    seed({ controls: [{ id: "a", type: "slider", column: "anio", widget: "range" }] });
    render(<Body />);
    await screen.findByText(t("nodes.controls.number.inexact"));
    expect(screen.queryByRole("combobox", { name: t("nodes.controls.from") })).toBeNull();
    expect(screen.getByRole("spinbutton", { name: t("nodes.controls.from") })).toBeInTheDocument();
  });

  it("says when a date range end was saved for a DATE column but runs against a TIMESTAMP one", () => {
    seed({
      controls: [
        { id: "a", type: "date", column: "momento", widget: "dateRange", value: ["2020-01-01", "2020-12-31"] },
        { id: "b", type: "date", column: "fecha", widget: "dateRange", value: ["2020-01-01", "2020-12-31"] },
      ],
      status: "success",
      result: stepResult(1),
    });
    render(<Body />);
    expect(screen.getAllByText(t("nodes.controls.date.otherKind"))).toHaveLength(1);
    expect(stored()[0].value).toEqual(["2020-01-01", "2020-12-31"]);
  });

  it("falls back from radios to a select above 8 options, in the bar and in «Configurar»", async () => {
    const values = Array.from({ length: 9 }, (_, i) => `L${i}`);
    db.executeQuery.mockImplementation((sql: string) => {
      if (sql.includes("AS v, COUNT(*) AS n")) {
        return Promise.resolve({ columns: [], rows: values.map((v) => ({ v, n: 1 })), totalRows: values.length, sql });
      }
      return Promise.resolve({ columns: [], rows: [{ lo: "L0", hi: "L8", d: values.length }], totalRows: 1, sql });
    });
    seed({ controls: [{ id: "a", type: "dropdown", column: "lengua", widget: "radio" }] });
    render(<Body />);
    await screen.findByText(t("nodes.controls.options.radioFallback", { max: 8 }));
    expect(screen.queryAllByRole("radio")).toHaveLength(0);
    expect((screen.getByRole("combobox", { name: "lengua" }) as HTMLSelectElement).options).toHaveLength(10);
    fireEvent.click(screen.getByRole("tab", { name: t("nodes.controls.tabs.configure") }));
    expect(screen.getByText(t("nodes.controls.hints.radioTooMany", { count: 9, max: 8 }))).toBeInTheDocument();
  });
});

describe("half-typed numbers and dates never reach the stored filter", () => {
  function typeHalf(input: HTMLElement) {
    Object.defineProperty(input, "validity", { configurable: true, value: { badInput: true } });
    fireEvent.change(input, { target: { value: "" } });
  }
  const settle = (ms: number) =>
    act(async () => {
      await vi.advanceTimersByTimeAsync(ms);
    });
  const outside = (controls: unknown[]) => act(() => dagStoreApi.getState().updateNodeConfig("f", { controls } as never));

  it("a pause after a half-typed number keeps the last filter (no timer)", async () => {
    vi.useFakeTimers();
    seed({ controls: [{ id: "a", type: "slider", column: "pct", widget: "atLeast", value: [5, OPEN_MAX] }] });
    render(<Body />);
    typeHalf(screen.getByRole("spinbutton", { name: "pct" }));
    await settle(2000);
    expect(stored()[0].value).toEqual([5, OPEN_MAX]);
  });

  it("unmounting with a half-typed number keeps the last filter", () => {
    seed({ controls: [{ id: "a", type: "slider", column: "pct", widget: "atLeast", value: [5, OPEN_MAX] }] });
    const { unmount } = render(<Body />);
    typeHalf(screen.getByRole("spinbutton", { name: "pct" }));
    unmount();
    expect(stored()[0].value).toEqual([5, OPEN_MAX]);
  });

  it("a half-typed number box is marked invalid", () => {
    seed({ controls: [{ id: "a", type: "slider", column: "pct", widget: "atLeast", value: [5, OPEN_MAX] }] });
    render(<Body />);
    const box = screen.getByRole("spinbutton", { name: "pct" });
    expect(box).not.toHaveAttribute("aria-invalid");
    typeHalf(box);
    expect(box).toHaveAttribute("aria-invalid", "true");
  });

  it("a half-typed number range warns with the number text and keeps the range after the pause", async () => {
    vi.useFakeTimers();
    seed({ controls: [{ id: "a", type: "slider", column: "pct", widget: "range", value: [1, 9] }] });
    render(<Body />);
    typeHalf(screen.getByRole("spinbutton", { name: t("nodes.controls.from") }));
    expect(screen.getByRole("alert")).toHaveTextContent(t("nodes.controls.issues.unfinishedNumber"));
    await settle(2000);
    expect(stored()[0].value).toEqual([1, 9]);
  });

  it("a valid other side next to a half-typed one does not widen the range", async () => {
    vi.useFakeTimers();
    seed({ controls: [{ id: "a", type: "date", column: "fecha", widget: "dateRange", value: ["2020-01-01", "2020-12-31"] }] });
    render(<Body />);
    const [from, to] = screen.getAllByLabelText(t("nodes.controls.from")).concat(screen.getAllByLabelText(t("nodes.controls.to")));
    typeHalf(from);
    fireEvent.change(to, { target: { value: "2020-11-30" } });
    await settle(2000);
    expect(stored()[0].value).toEqual(["2020-01-01", "2020-12-31"]);
  });

  it("unmounting a half-typed range keeps the stored one", () => {
    seed({ controls: [{ id: "a", type: "slider", column: "pct", widget: "range", value: [1, 9] }] });
    const { unmount } = render(<Body />);
    typeHalf(screen.getByRole("spinbutton", { name: t("nodes.controls.from") }));
    unmount();
    expect(stored()[0].value).toEqual([1, 9]);
  });

  it("the warning goes away when the stored value changes from outside", () => {
    seed({ controls: [{ id: "a", type: "slider", column: "pct", widget: "atLeast", value: [5, OPEN_MAX] }] });
    render(<Body />);
    const box = screen.getByRole("spinbutton", { name: "pct" });
    typeHalf(box);
    fireEvent.blur(box);
    expect(screen.getByRole("alert")).toBeInTheDocument();
    outside([{ id: "a", type: "slider", column: "pct", widget: "atLeast", value: [7, OPEN_MAX] }]);
    expect(screen.queryByRole("alert")).toBeNull();
    expect(box).not.toHaveAttribute("aria-invalid");
  });

  it("the range warning goes away when the stored range changes from outside", () => {
    seed({ controls: [{ id: "a", type: "date", column: "fecha", widget: "dateRange", value: ["2020-01-01", "2020-12-31"] }] });
    render(<Body />);
    const from = screen.getByLabelText(t("nodes.controls.from"));
    typeHalf(from);
    fireEvent.blur(from);
    expect(screen.getByRole("alert")).toBeInTheDocument();
    outside([{ id: "a", type: "date", column: "fecha", widget: "dateRange", value: ["2020-02-01", "2020-12-31"] }]);
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
