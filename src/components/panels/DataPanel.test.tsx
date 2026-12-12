import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { t, tp } from "@/i18n";
import { dataStoreApi } from "@/stores/dataStore";
import DataPanel from "./DataPanel";
import StylePanel from "./StylePanel";
import { isSupported, loadDataFile } from "@/db/fileLoader";
import type { DataTable } from "@/types/data";

vi.mock("@/db/fileLoader", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/db/fileLoader")>()),
  loadDataFile: vi.fn(),
}));
const loadDataFileMock = vi.mocked(loadDataFile);

const table = (name: string, extra: Partial<DataTable> = {}): DataTable => ({
  name,
  rowCount: 10,
  columns: [
    { name: "id", type: "INTEGER", nullable: false, role: "join_key" },
    { name: "nombre", type: "VARCHAR", nullable: true },
  ],
  ...extra,
});

const geoTable = table("estados", {
  columns: [
    { name: "geom", type: "GEOMETRY", nullable: false, role: "geometry" },
    { name: "cve", type: "VARCHAR", nullable: false },
  ],
  suggestedMapFlows: [
    {
      geoTableName: "estados",
      dataTableName: "ventas",
      join: { leftColumn: "cve", rightColumn: "estado", score: 80, sharedValueCount: 20, sampleCoverage: 1, reason: "same key" },
    },
  ],
});

const deleteFile = vi.fn(async (name: string) => {
  dataStoreApi.setState((s) => ({ tables: s.tables.filter((x) => x.name !== name) }));
});
const refreshMapFlows = vi.fn(async () => {});

function renderPanel(props: Partial<React.ComponentProps<typeof DataPanel>> = {}) {
  return render(<DataPanel onAddFromNode={vi.fn()} onCreateMapFlow={vi.fn()} {...props} />);
}

beforeEach(() => {
  deleteFile.mockClear();
  refreshMapFlows.mockClear();
  loadDataFileMock.mockReset();
  dataStoreApi.setState({ tables: [table("ventas"), table("clientes")], deleteFile, refreshMapFlows });
});

afterEach(() => {
  dataStoreApi.setState({ tables: [] });
});

describe("DataPanel", () => {
  it("is a labelled section with the heading and a disclosure that hides the body", async () => {
    const user = userEvent.setup();
    renderPanel();
    expect(screen.getByRole("region", { name: t("sidebar.data.heading") })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: t("sidebar.data.heading") })).toHaveAttribute("id", "vt-data-heading");

    const toggle = screen.getByRole("button", { name: t("sidebar.data.hide") });
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(toggle).toHaveAttribute("aria-controls", "vt-data-body");
    expect(document.getElementById("vt-data-body")).not.toBeNull();

    await user.click(toggle);
    const collapsed = screen.getByRole("button", { name: t("sidebar.data.show") });
    expect(collapsed).toHaveAttribute("aria-expanded", "false");
    expect(document.getElementById("vt-data-body")).toBeNull();
    expect(collapsed).not.toHaveAttribute("aria-controls");

    await user.click(collapsed);
    expect(document.getElementById("vt-data-body")).not.toBeNull();
  });

  it("lists the same formats in the drop hint, the error and the file input accept", () => {
    // "JSON" in the visible list covers both .json and .jsonl (JSON Lines).
    const list = "CSV, TSV, JSON, Parquet, GeoJSON o TopoJSON";
    expect(t("sidebar.data.empty.drop")).toContain(list);
    expect(tp("sidebar.data.errors.unsupported", 1, { names: "a.xyz" })).toContain(list);
    renderPanel();
    const accept = document.querySelector('input[type="file"]')?.getAttribute("accept");
    expect(accept).toBe(".csv,.tsv,.json,.jsonl,.parquet,.geojson,.topojson");
    for (const ext of accept!.split(",")) {
      expect(isSupported(`archivo${ext}`), ext).toBe(true);
    }
  });

  it("sets aria-controls on a row toggle only while expanded", async () => {
    const user = userEvent.setup();
    renderPanel();
    const row = screen.getByRole("button", { name: /^ventas / });
    expect(row).not.toHaveAttribute("aria-controls");
    await user.click(row);
    const id = row.getAttribute("aria-controls");
    expect(id).toBeTruthy();
    expect(document.getElementById(id as string)).not.toBeNull();
  });

  it("exposes the row toggle with aria-expanded and Enter expands it", async () => {
    const user = userEvent.setup();
    renderPanel();
    const row = screen.getByRole("button", { name: /^ventas / });
    expect(row).toHaveAttribute("aria-expanded", "false");
    row.focus();
    await user.keyboard("{Enter}");
    expect(row).toHaveAttribute("aria-expanded", "true");
    expect(document.getElementById(row.getAttribute("aria-controls")!)).not.toBeNull();
    expect(screen.getByText("nombre")).toBeInTheDocument();
    expect(screen.getByText(t("sidebar.data.roles.join_key"))).toBeInTheDocument();
  });

  it("reaches the named row actions with Tab and they reveal on focus and on touch", async () => {
    const user = userEvent.setup();
    const onAddFromNode = vi.fn();
    renderPanel({ onAddFromNode });
    screen.getByRole("button", { name: /^ventas / }).focus();
    await user.tab();
    const open = screen.getByRole("button", { name: t("sidebar.data.row.openAsSource", { table: "ventas" }) });
    expect(open).toHaveFocus();
    await user.tab();
    const del = screen.getByRole("button", { name: t("sidebar.data.row.deleteTable", { table: "ventas" }) });
    expect(del).toHaveFocus();
    for (const button of [open, del]) {
      expect(button.className).toContain("group-focus-within:opacity-100");
      expect(button.className).toContain("focus-visible:opacity-100");
      expect(button.className).toContain("[@media(hover:none)]:opacity-100");
      expect(button.className).toContain("min-w-6");
    }
    expect(del.className).toContain("bg-danger-strong");
    await user.click(open);
    expect(onAddFromNode).toHaveBeenCalledWith("ventas");
  });

  it("offers the map action only for geospatial tables with a suggestion", async () => {
    const user = userEvent.setup();
    const onCreateMapFlow = vi.fn();
    dataStoreApi.setState({ tables: [geoTable, table("ventas")] });
    renderPanel({ onCreateMapFlow });
    const create = screen.getByRole("button", { name: t("sidebar.data.row.createMap", { table: "estados" }) });
    expect(screen.queryByRole("button", { name: t("sidebar.data.row.createMap", { table: "ventas" }) })).toBeNull();
    await user.click(create);
    expect(onCreateMapFlow).toHaveBeenCalledWith("estados", geoTable.suggestedMapFlows![0]);

    await user.click(screen.getByRole("button", { name: /^estados / }));
    expect(screen.getByText(t("sidebar.data.suggestion.title"))).toBeInTheDocument();
    expect(screen.getByText(tp("sidebar.data.suggestion.checked", 1))).toBeInTheDocument();
  });

  it("confirms before deleting, only Eliminar deletes, and focus moves to the next row", async () => {
    const user = userEvent.setup();
    renderPanel();
    const del = () => screen.getByRole("button", { name: t("sidebar.data.row.deleteTable", { table: "ventas" }) });

    await user.click(del());
    const dialog = await screen.findByRole("dialog");
    expect(screen.getByRole("button", { name: t("common.actions.cancel") })).toHaveFocus();
    await user.click(screen.getByRole("button", { name: t("common.actions.cancel") }));
    expect(deleteFile).not.toHaveBeenCalled();
    expect(dialog).not.toBeInTheDocument();

    await user.click(del());
    await screen.findByRole("dialog");
    await user.click(screen.getByRole("button", { name: t("common.actions.delete") }));
    expect(deleteFile).toHaveBeenCalledWith("ventas");
    await waitFor(() => expect(screen.getByRole("button", { name: /^clientes / })).toHaveFocus());
  });

  it("filters with a labelled search field and shows the empty result in Spanish", async () => {
    const user = userEvent.setup();
    renderPanel();
    const search = screen.getByLabelText(t("sidebar.data.searchLabel"));
    await user.type(search, "cli");
    expect(screen.queryByRole("button", { name: /^ventas / })).toBeNull();
    expect(screen.getByRole("button", { name: /^clientes / })).toBeInTheDocument();
    await user.clear(search);
    await user.type(search, "zzz");
    expect(screen.getByText(t("sidebar.data.noResults", { query: "zzz" }))).toBeInTheDocument();
  });

  it("pluralizes the table count", () => {
    dataStoreApi.setState({ tables: [table("ventas")] });
    renderPanel();
    expect(screen.getByText("1 tabla")).toBeInTheDocument();
    act(() => dataStoreApi.setState({ tables: [table("a"), table("b")] }));
    expect(screen.getByText("2 tablas")).toBeInTheDocument();
  });

  it("shows the Spanish empty state with the sample-data button", () => {
    dataStoreApi.setState({ tables: [] });
    renderPanel();
    const sample = screen.getByRole("button", { name: t("sidebar.data.empty.loadSample") });
    expect(sample.className).toContain("bg-accent-strong");
    expect(screen.getByRole("button", { name: t("sidebar.data.upload") })).toBeInTheDocument();
  });

  it("has no title attributes anywhere", async () => {
    const user = userEvent.setup();
    dataStoreApi.setState({ tables: [geoTable, table("ventas")] });
    const { container } = renderPanel();
    await user.click(screen.getByRole("button", { name: /^estados / }));
    expect(container.querySelectorAll("[title]")).toHaveLength(0);
  });
});

describe("DataPanel long table names", () => {
  const long = "estados_indicadores_municipales_1";
  const rowName = new RegExp(`^${long} `);

  it("keeps the whole name as the accessible name and shows the tail of the visible text", () => {
    dataStoreApi.setState({ tables: [table(long)] });
    const { container } = renderPanel();
    const row = screen.getByRole("button", { name: rowName });
    expect(row).toHaveAccessibleName(`${long} ${tp("sidebar.data.row.columns", 2)}`);
    // The end of the name (the server's _1 suffix) is its own, never-clipped piece.
    const tail = Array.from(container.querySelectorAll("[aria-hidden='true'] > span")).map((el) => el.textContent);
    expect(tail.at(-1)).toBe("_1");
    expect(tail.at(-1)).toMatch(/_1$/);
  });

  it("shows the full name in a tooltip on hover and on keyboard focus", async () => {
    vi.useFakeTimers();
    try {
      dataStoreApi.setState({ tables: [table(long)] });
      renderPanel();
      const row = screen.getByRole("button", { name: rowName });
      fireEvent.pointerEnter(row, { pointerType: "mouse" });
      act(() => vi.advanceTimersByTime(150));
      expect(document.querySelector(".vt-tooltip")?.textContent).toBe(long);
      fireEvent.pointerLeave(row, { pointerType: "mouse" });
      act(() => vi.advanceTimersByTime(200));
      expect(document.querySelector(".vt-tooltip")).toBeNull();
      const original = Element.prototype.matches;
      vi.spyOn(Element.prototype, "matches").mockImplementation(function (this: Element, selector: string) {
        return selector === ":focus-visible" ? true : original.call(this, selector);
      });
      act(() => row.focus());
      act(() => vi.advanceTimersByTime(150));
      expect(document.querySelector(".vt-tooltip")?.textContent).toBe(long);
    } finally {
      vi.restoreAllMocks();
      vi.useRealTimers();
    }
  });

  it("also opens the tooltip for a short name, keeps its suffix apart and adds no description", () => {
    vi.useFakeTimers();
    try {
      dataStoreApi.setState({ tables: [table("estados_2")] });
      const { container } = renderPanel();
      const row = screen.getByRole("button", { name: /^estados_2 / });
      expect(row).not.toHaveAttribute("aria-describedby");
      const parts = Array.from(container.querySelectorAll("[aria-hidden='true'] > span")).map((el) => el.textContent);
      expect(parts).toEqual(["estados", "_2"]);
      fireEvent.pointerEnter(row, { pointerType: "mouse" });
      act(() => vi.advanceTimersByTime(150));
      expect(document.querySelector(".vt-tooltip")?.textContent).toBe("estados_2");
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("DataPanel upload notices", () => {
  const file = (name: string, size = 10) => {
    const f = new File(["x"], name, { type: "text/csv" });
    Object.defineProperty(f, "size", { value: size });
    return f;
  };
  const upload = async (files: File[]) => {
    const user = userEvent.setup({ applyAccept: false });
    const { container } = renderPanel();
    await user.upload(container.querySelector("input[type='file']") as HTMLInputElement, files);
  };

  it("names the files left out by the per-minute limit and says to wait a minute", async () => {
    loadDataFileMock.mockImplementation(async (f: File) => {
      if (/^a[0-6]\./.test(f.name)) throw new Error("ThrottlerException: Too Many Requests");
      return table(f.name);
    });
    await upload(["a0", "a1", "a2", "a3", "a4", "a5", "a6", "ok"].map((n) => file(`${n}.csv`)));
    const dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveTextContent(tp("sidebar.data.errors.uploadTitle", 7));
    expect(dialog).toHaveTextContent("a0.csv, a1.csv, a2.csv, a3.csv, a4.csv y 2 más");
    expect(dialog).toHaveTextContent("30 archivos por minuto, contando los que subiste hace poco");
    expect(dialog).toHaveTextContent("Espera un minuto y vuelve a subirlos");
    expect(dialog).not.toHaveTextContent("ok.csv");
  });

  it("recognises an HTTP 429 text too", async () => {
    loadDataFileMock.mockImplementation(async (f: File) => { throw new Error(`Error 429 al subir ${f.name}`); });
    await upload([file("solo.csv")]);
    const dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveTextContent("No se subió solo.csv");
    expect(dialog).toHaveTextContent("Espera un minuto");
  });

  it("does not take a file name containing 429 for the rate limit", async () => {
    loadDataFileMock.mockImplementation(async (f: File) => { throw new Error(`Error 500 al subir ${f.name}`); });
    await upload([file("datos-429.csv")]);
    const dialog = await screen.findByRole("dialog");
    expect(dialog).not.toHaveTextContent("Espera un minuto");
  });

  it("says a malformed JSON file could not be read as JSON, with a period between the two sentences", async () => {
    // Real server answer (400) for a broken .json upload.
    const server =
      'Invalid Input Error: Malformed JSON in file "./uploads/1797040589041-952e21d1-datos_429.json", at byte 2 in record/value 2: unexpected end of data. \n\nLINE 1: CREATE OR REPLACE TABLE "datos_429" AS SELECT * FROM read_json(\'./...\n                                                     ';
    loadDataFileMock.mockImplementation(async () => { throw new Error(server); });
    await upload([file("datos_429.json")]);
    const dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveTextContent(`${t("errors.fileRead.title", { format: "JSON" })}. ${t("errors.fileRead.hint")}`);
    expect(dialog).not.toHaveTextContent(t("errors.date.title"));
  });

  it("keeps the too-big warning when another file of the batch fails to upload", async () => {
    loadDataFileMock.mockImplementation(async (f: File) => { throw new Error(`Error 429 al subir ${f.name}`); });
    await upload([file("enorme.csv", 600 * 1024 * 1024), file("bien.csv")]);
    const dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveTextContent("enorme.csv");
    expect(dialog).toHaveTextContent("No se subió bien.csv");
  });

  it("shows both problems when a batch has a too-big file and an unsupported one", async () => {
    loadDataFileMock.mockImplementation(async (f: File) => table(f.name));
    await upload([file("enorme.csv", 600 * 1024 * 1024), file("notas.docx"), file("bien.csv")]);
    const dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveTextContent("enorme.csv");
    expect(dialog).toHaveTextContent("notas.docx");
    expect(loadDataFileMock).toHaveBeenCalledTimes(1);
  });
});

describe("DataPanel batch upload", () => {
  const file = (name: string) => new File(["x"], name, { type: "text/csv" });
  const tableOf = (f: File) => table(f.name.replace(/\.csv$/, ""));
  /** Uploads through the file input and reports how many times the table list changed meanwhile. */
  const uploadCounting = async (files: File[]) => {
    const user = userEvent.setup({ applyAccept: false });
    const { container } = renderPanel();
    let listChanges = 0;
    let last = dataStoreApi.getState().tables;
    const unsubscribe = dataStoreApi.subscribe(() => {
      const next = dataStoreApi.getState().tables;
      if (next !== last) listChanges += 1;
      last = next;
    });
    await user.upload(container.querySelector("input[type='file']") as HTMLInputElement, files);
    await waitFor(() => expect(screen.getByRole("button", { name: t("sidebar.data.upload") })).toBeInTheDocument());
    unsubscribe();
    return listChanges;
  };

  it("adds every table of a batch in one change of the list and asks for map suggestions once", async () => {
    loadDataFileMock.mockImplementation(async (f: File) => tableOf(f));
    const names = Array.from({ length: 23 }, (_, i) => `t${i + 1}`);
    const listChanges = await uploadCounting(names.map((n) => file(`${n}.csv`)));
    expect(loadDataFileMock).toHaveBeenCalledTimes(23);
    expect(listChanges).toBe(1);
    expect(refreshMapFlows).toHaveBeenCalledTimes(1);
    // The tables that were there stay first; the new ones follow in the order the files were chosen.
    expect(dataStoreApi.getState().tables.map((x) => x.name)).toEqual(["ventas", "clientes", ...names]);
    expect(screen.getByText(tp("common.counts.tables", 25))).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^t23 / })).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("keeps the tables that did upload when a file in the middle fails, and still reports the failure", async () => {
    loadDataFileMock.mockImplementation(async (f: File) => {
      if (f.name === "roto.csv") throw new Error("Error 500 al subir roto.csv");
      return tableOf(f);
    });
    const listChanges = await uploadCounting([file("uno.csv"), file("roto.csv"), file("dos.csv")]);
    expect(listChanges).toBe(1);
    expect(refreshMapFlows).toHaveBeenCalledTimes(1);
    expect(dataStoreApi.getState().tables.map((x) => x.name)).toEqual(["ventas", "clientes", "uno", "dos"]);
    expect(await screen.findByRole("dialog")).toHaveTextContent(tp("sidebar.data.errors.uploadTitle", 1));
  });

  it("leaves the list alone and asks for nothing when every file fails", async () => {
    loadDataFileMock.mockImplementation(async (f: File) => { throw new Error(`Error 500 al subir ${f.name}`); });
    const before = dataStoreApi.getState().tables;
    const listChanges = await uploadCounting([file("a.csv"), file("b.csv")]);
    expect(listChanges).toBe(0);
    expect(dataStoreApi.getState().tables).toBe(before);
    expect(refreshMapFlows).not.toHaveBeenCalled();
    expect(await screen.findByRole("dialog")).toHaveTextContent(tp("sidebar.data.errors.uploadTitle", 2));
  });

  it("replaces a table that comes back with a name already listed instead of listing it twice", async () => {
    loadDataFileMock.mockImplementation(async () => table("ventas", { rowCount: 99 }));
    const listChanges = await uploadCounting([file("ventas.csv"), file("otra.csv")]);
    expect(listChanges).toBe(1);
    const tables = dataStoreApi.getState().tables;
    expect(tables.map((x) => x.name)).toEqual(["clientes", "ventas"]);
    expect(tables[1].rowCount).toBe(99);
  });

  it("uploads a single file the same way", async () => {
    loadDataFileMock.mockImplementation(async (f: File) => tableOf(f));
    const listChanges = await uploadCounting([file("sola.csv")]);
    expect(listChanges).toBe(1);
    expect(refreshMapFlows).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: /^sola / })).toBeInTheDocument();
  });

  it("uploads dropped files through the same batch", async () => {
    loadDataFileMock.mockImplementation(async (f: File) => tableOf(f));
    renderPanel();
    let listChanges = 0;
    let last = dataStoreApi.getState().tables;
    const unsubscribe = dataStoreApi.subscribe(() => {
      const next = dataStoreApi.getState().tables;
      if (next !== last) listChanges += 1;
      last = next;
    });
    fireEvent.drop(screen.getByRole("region", { name: t("sidebar.data.heading") }), {
      dataTransfer: { files: [file("x.csv"), file("y.csv"), file("z.csv")] },
    });
    await waitFor(() => expect(screen.getByRole("button", { name: /^z / })).toBeInTheDocument());
    unsubscribe();
    expect(listChanges).toBe(1);
    expect(refreshMapFlows).toHaveBeenCalledTimes(1);
  });
});

describe("StylePanel", () => {
  it("has a heading and a named close button", () => {
    const { container } = render(<StylePanel />);
    expect(screen.getByRole("heading", { level: 2, name: t("sidebar.style.heading") })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: t("sidebar.style.close") })).toBeInTheDocument();
    expect(container.querySelectorAll("[title]")).toHaveLength(0);
  });
});
