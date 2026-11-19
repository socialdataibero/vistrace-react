import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { t, tp } from "@/i18n";
import { dataStoreApi } from "@/stores/dataStore";
import DataPanel from "./DataPanel";
import StylePanel from "./StylePanel";
import { isSupported } from "@/db/fileLoader";
import type { DataTable } from "@/types/data";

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

function renderPanel(props: Partial<React.ComponentProps<typeof DataPanel>> = {}) {
  return render(<DataPanel onAddFromNode={vi.fn()} onCreateMapFlow={vi.fn()} {...props} />);
}

beforeEach(() => {
  deleteFile.mockClear();
  dataStoreApi.setState({ tables: [table("ventas"), table("clientes")], deleteFile });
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

describe("StylePanel", () => {
  it("has a heading and a named close button", () => {
    const { container } = render(<StylePanel />);
    expect(screen.getByRole("heading", { level: 2, name: t("sidebar.style.heading") })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: t("sidebar.style.close") })).toBeInTheDocument();
    expect(container.querySelectorAll("[title]")).toHaveLength(0);
  });
});
