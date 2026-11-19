/**
 * The filter bar of the "Filtro interactivo" step against the real dag store (src/stores/dagStore.ts) and the
 * real executor: only the transport (`@/db/duckdb`) is mocked, so the assertions see the exact stored config
 * and the exact SQL the step sends.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { DAGNode } from "@/engine/types";
import type { QueryResult } from "@/types/nodes";
import { t } from "@/i18n";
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
};

/** Accessible name of a field of the n-th card in «Configurar»: «Columna (filtro 2)». */
function field(key: keyof typeof FIELD_TEXT, n = 1): string {
  return `${FIELD_TEXT[key]} ${t("nodes.controls.ofFilter", { n })}`;
}

const stored = () => (dagStoreApi.getState().nodes.f.config as { controls: FilterControl[] }).controls;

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
    expect(Array.from(widgetSelect.options).map((option) => option.value)).toEqual(["select", "radio", "toggle", "search"]);
  });

  it("changing the column or the widget clears the value; texts keep the step's SQL", () => {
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
    const card = screen.getAllByRole("listitem")[0];
    fireEvent.change(within(card).getByLabelText(field("column")), { target: { value: "anio" } });
    expect(stored()[0]).toEqual({ id: "a", type: "dropdown", column: "anio", widget: "select", label: "Lengua" });
    expect(executeDirty).toHaveBeenCalledTimes(1);

    fireEvent.change(within(screen.getAllByRole("listitem")[1]).getByLabelText(field("widget", 2)), { target: { value: "select" } });
    expect(stored()[1]).toEqual({ id: "b", type: "dropdown", column: "nombre", widget: "select" });
  });

  it("commits label, allLabel and suffix texts on blur only, without changing the signature", () => {
    seed({ controls: [{ id: "a", type: "dropdown", column: "lengua", widget: "select" }] });
    const update = vi.fn(realUpdateNodeConfig);
    dagStoreApi.setState({ updateNodeConfig: update });
    const { executeDirty } = controlledRuns();
    render(<Body />);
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
    expect(executeDirty).not.toHaveBeenCalled();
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

describe("widgets write exactly the stored object the contract specifies", () => {
  it("select: the option exactly as the query returned it; the executor gets \"c\" = 'v'", async () => {
    seed({ controls: [{ id: "a", type: "dropdown", column: "lengua", widget: "select", allLabel: "Todas las lenguas" }] });
    render(<Body />);
    const select = screen.getByLabelText("lengua") as HTMLSelectElement;
    await waitFor(() => expect(select.options.length).toBe(4));
    expect(select.options[0]).toHaveTextContent("Todas las lenguas");
    fireEvent.change(select, { target: { value: "Náhuatl" } });
    expect(stored()[0]).toEqual({ id: "a", type: "dropdown", column: "lengua", widget: "select", allLabel: "Todas las lenguas", value: "Náhuatl" });
    await waitFor(() => expect(db.executeQueryLimited).toHaveBeenCalled());
    expect(db.executeQueryLimited.mock.calls[0][0]).toContain(`SELECT * FROM "_node_up" WHERE "lengua" = 'Náhuatl'`);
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

    // The slider shares the draft; its extent comes from the data.
    const slider = await screen.findByRole("slider", { name: t("nodes.controls.slider", { label: "anio" }) });
    expect(slider).toHaveAttribute("min", "1990");
    expect(slider).toHaveAttribute("max", "2025");
    expect(slider).toHaveAttribute("step", "1");
    fireEvent.change(slider, { target: { value: "2010" } });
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
});

describe("runs", () => {
  it("keeps at most one run in flight and runs once more with the newest config", async () => {
    vi.useFakeTimers();
    seed({ controls: [{ id: "a", type: "text", column: "nombre", widget: "search" }], downstream: true });
    const { executeDirty, runs } = controlledRuns();
    render(<Body />);
    const box = screen.getByRole("searchbox", { name: "nombre" });
    fireEvent.change(box, { target: { value: "s" } });
    fireEvent.keyDown(box, { key: "Enter" });
    expect(executeDirty).toHaveBeenCalledTimes(1);
    // The commit emptied the step and the step after it.
    expect(dagStoreApi.getState().nodes.down.result).toBeNull();
    expect(screen.getByRole("status")).toHaveTextContent(t("nodes.controls.status.applying"));

    fireEvent.change(box, { target: { value: "sa" } });
    fireEvent.keyDown(box, { key: "Enter" });
    fireEvent.change(box, { target: { value: "san" } });
    fireEvent.keyDown(box, { key: "Enter" });
    expect(executeDirty).toHaveBeenCalledTimes(1);

    await act(async () => {
      runs[0].finish();
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(executeDirty).toHaveBeenCalledTimes(2);
    expect(runs[1].controls[0].value).toBe("san");
    await act(async () => {
      runs[1].finish();
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(executeDirty).toHaveBeenCalledTimes(2);
    expect(screen.getByRole("status")).toHaveTextContent("Mostrando 2 de 10 filas");
  });

  it("does not run when no filter is active and says the next steps wait", async () => {
    seed({
      controls: [{ id: "a", type: "dropdown", column: "lengua", widget: "select", value: "Maya" }],
      status: "success",
      result: stepResult(1),
      downstream: true,
    });
    const { executeDirty } = controlledRuns();
    render(<Body />);
    expect(screen.getByRole("status")).toHaveTextContent("Mostrando 1 de 10 filas");
    fireEvent.click(screen.getByRole("button", { name: t("nodes.controls.clearAll") }));
    expect(stored()).toEqual([{ id: "a", type: "dropdown", column: "lengua", widget: "select" }]);
    expect(executeDirty).not.toHaveBeenCalled();
    expect(dagStoreApi.getState().nodes.f.result).toBeNull();
    expect(dagStoreApi.getState().nodes.down.result).toBeNull();
    expect(screen.getByRole("status")).toHaveTextContent(t("nodes.controls.status.noneActive"));
    expect(screen.getByText(t("nodes.controls.inputRows"))).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: t("nodes.controls.clearAll") })).toBeNull();
    await settle();
    expect(executeDirty).not.toHaveBeenCalled();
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

  it("runs once on mount when the step is idle with active filters, never when it is in error or done", async () => {
    let harness = controlledRuns();
    seed({ controls: [{ id: "a", type: "dropdown", column: "lengua", value: "Maya" }] });
    const first = render(<Body />);
    await settle();
    expect(harness.executeDirty).toHaveBeenCalledTimes(1);
    first.unmount();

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
  it("flushes a pending draft when the view changes, then marks the preview busy while it applies", () => {
    seed({ controls: [{ id: "a", type: "slider", column: "pct", widget: "atLeast" }], status: "idle" });
    const { executeDirty } = controlledRuns();
    render(<Body />);
    fireEvent.change(screen.getByRole("spinbutton", { name: "pct" }), { target: { value: "2" } });
    expect(stored()[0]).toEqual({ id: "a", type: "slider", column: "pct", widget: "atLeast" });
    fireEvent.click(screen.getByRole("tab", { name: t("nodes.controls.tabs.configure") }));
    expect(stored()[0].value).toEqual([2, OPEN_MAX]);
    expect(executeDirty).toHaveBeenCalledTimes(1);
  });
});

describe("review fixes", () => {
  it("does not leave the previous filter's rows when the filters are cleared during a run", async () => {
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
    await act(async () => {
      // The store writes the Zapoteco rows onto the (now cleared) step and the steps after it get rows too.
      runs[0].finish();
      dagStoreApi.setState((state) => ({ nodes: { ...state.nodes, down: { ...state.nodes.down, status: "success", result: stepResult(2) } } }));
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(executeDirty).toHaveBeenCalledTimes(1);
    expect(stored()).toEqual([{ id: "a", type: "dropdown", column: "lengua", widget: "select" }]);
    expect(dagStoreApi.getState().nodes.f.result).toBeNull();
    expect(dagStoreApi.getState().nodes.f.status).toBe("idle");
    expect(dagStoreApi.getState().nodes.down.result).toBeNull();
    expect(screen.getByRole("status")).toHaveTextContent(t("nodes.controls.status.noneActive"));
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
