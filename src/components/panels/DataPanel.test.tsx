import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { t, tp } from "@/i18n";
import { dataStoreApi } from "@/stores/dataStore";
import DataPanel from "./DataPanel";
import StylePanel from "./StylePanel";
import { isSupported } from "@/db/fileLoader";
import type { DataTable } from "@/types/data";
import type { ColumnInfo } from "@/types/nodes";
import type { CatalogManifest } from "@/lib/catalogoDatos";
import type { CatalogManifestState } from "@/hooks/useCatalogManifest";

const hoisted = vi.hoisted(() => {
  // Two entries of the real manifest.json: `estados` (geometry) and `indicador` (csv).
  const FIXTURE: CatalogManifest = {
    version: 1,
    origen: "Plantilla-Frameworks-main/src/data/muestra",
    entradas: [
      {
        id: "estados",
        archivo: "estados.geojson",
        formato: "geojson",
        nombre: "Estados de México (geometría)",
        descripcion: "Polígonos de los 32 estados con clave, nombre, región, rejilla de mosaico y centroide.",
        procedencia: "Geometría real de referencia, no es dato de muestra; archivo de la plantilla: entidades.geojson.",
        clave: "cve_ent (1–32)",
        filas: 32,
        bytes: 190000,
        sha256: "0".repeat(64),
        geometria: true,
        fuentes: ["src/data/muestra/entidades.geojson", "src/components/geografia.js"],
        origenGeometria: "Origen no declarado en la plantilla.",
        columnas: [
          { nombre: "cve_ent", tipo: "entero", unidad: null },
          { nombre: "entidad", tipo: "texto", unidad: null },
          { nombre: "iso", tipo: "texto", unidad: null },
          { nombre: "corto", tipo: "texto", unidad: null },
          { nombre: "region", tipo: "texto", unidad: null },
          { nombre: "col", tipo: "entero", unidad: "columna de la rejilla (0–11)" },
          { nombre: "fila", tipo: "entero", unidad: "fila de la rejilla (0–5)" },
          { nombre: "lon", tipo: "decimal", unidad: "grados" },
          { nombre: "lat", tipo: "decimal", unidad: "grados" },
          { nombre: "geometry", tipo: "geometria", unidad: null },
        ],
        notas: [
          "La geometría es texto GeoJSON: en el código usa JSON.parse(d.geometry).",
          "Anillos exteriores en sentido horario (convención de d3); no los inviertas.",
          "Rejilla de mosaico mx_state_grid3 del paquete geofacet (Ryan Hafen).",
          "El centroide es el del anillo exterior más grande.",
        ],
      },
      {
        id: "indicador",
        archivo: "indicador.csv",
        formato: "csv",
        nombre: "Indicador por estado, año y sexo",
        descripcion: "Porcentaje con numerador, denominador, error estándar y casos; 2000 a 2020 cada cinco años.",
        procedencia: "Datos de muestra (sintéticos); archivo de la plantilla: indicador.csv.",
        clave: "cve_ent, anio, sexo",
        filas: 465,
        bytes: 32000,
        sha256: "0".repeat(64),
        geometria: false,
        fuentes: ["src/data/muestra/indicador.csv"],
        origenGeometria: null,
        columnas: [
          { nombre: "cve_ent", tipo: "entero", unidad: null },
          { nombre: "entidad", tipo: "texto", unidad: null },
          { nombre: "region", tipo: "texto", unidad: null },
          { nombre: "anio", tipo: "entero", unidad: null },
          { nombre: "sexo", tipo: "texto", unidad: null },
          { nombre: "num", tipo: "entero", unidad: "personas (expandidas)" },
          { nombre: "den", tipo: "entero", unidad: "personas (expandidas)" },
          { nombre: "pct", tipo: "decimal", unidad: "% (0–100) = 100·num/den" },
          { nombre: "ee", tipo: "decimal", unidad: "puntos porcentuales (error estándar de pct)" },
          { nombre: "casos", tipo: "entero", unidad: "registros de la muestra" },
        ],
        notas: [],
      },
    ],
  };
  const retry = vi.fn();
  const state: { current: CatalogManifestState } = { current: { status: "ready", manifest: FIXTURE } };
  return { FIXTURE, retry, state };
});

vi.mock("@/hooks/useCatalogManifest", () => ({
  useCatalogManifest: () => ({ ...hoisted.state.current, retry: hoisted.retry }),
}));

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

describe("DataPanel catalog", () => {
  const catalogColumns = (id: string): ColumnInfo[] =>
    hoisted.FIXTURE.entradas
      .find((e) => e.id === id)!
      .columnas.map((c) => ({ name: c.nombre, type: c.tipo === "texto" ? "VARCHAR" : "BIGINT", nullable: true }));

  it("shows the catalog collapsed when the account has tables", () => {
    renderPanel();
    const toggle = screen.getByRole("button", { name: t("sidebar.data.catalog.heading") });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(document.querySelector("li[data-catalogo-id]")).toBeNull();
  });

  it("keeps the sample button, adds the catalog hint and opens the catalog with no tables", () => {
    dataStoreApi.setState({ tables: [] });
    renderPanel();
    const sample = screen.getByRole("button", { name: t("sidebar.data.empty.loadSample") });
    expect(sample.className).toContain("bg-accent-strong");
    expect(screen.getByText(t("sidebar.data.empty.catalogHint"))).toBeInTheDocument();
    const toggle = screen.getByRole("button", { name: t("sidebar.data.catalog.heading") });
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(document.querySelectorAll("li[data-catalogo-id]")).toHaveLength(2);
  });

  it("writes the catalog hint in Spanish under the sample button", () => {
    dataStoreApi.setState({ tables: [] });
    renderPanel();
    expect(
      screen.getByText("También puedes empezar con una tabla del catálogo de datos, aquí abajo."),
    ).toBeInTheDocument();
  });

  it("passes its search to the catalog, which opens and filters", async () => {
    const user = userEvent.setup();
    const { container } = renderPanel();
    await user.type(screen.getByLabelText(t("sidebar.data.searchLabel")), "indic");
    const toggle = screen.getByRole("button", { name: t("sidebar.data.catalog.heading") });
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    const items = container.querySelectorAll("li[data-catalogo-id]");
    expect(items).toHaveLength(1);
    expect(items[0]).toHaveAttribute("data-catalogo-id", "indicador");
  });

  it("keeps words apart in the accessible name of a catalog table's row", () => {
    dataStoreApi.setState({
      tables: [
        table("estados_2", {
          columns: [
            ...catalogColumns("estados").filter((c) => c.name !== "geometry"),
            { name: "geometry", type: "GEOMETRY", nullable: true, role: "geometry" },
          ],
        }),
      ],
    });
    renderPanel();
    const row = screen.getByRole("button", { name: /^estados_2/ });
    expect(row).toHaveAccessibleName(
      `estados_2 Estados de México (geometría) ${t("sidebar.data.row.geoBadge")} ${tp("sidebar.data.row.columns", 10)}`,
    );
  });

  it("puts the catalog name on a second line, so the real name keeps the whole first line", () => {
    dataStoreApi.setState({ tables: [table("estados", { columns: catalogColumns("estados") })] });
    renderPanel();
    const row = screen.getByRole("button", { name: /^estados / });
    const real = within(row).getByText("estados");
    const catalogName = within(row).getByText("Estados de México (geometría)");
    const firstLine = real.parentElement as HTMLElement;
    expect(firstLine.className.split(/\s+/)).toEqual(expect.arrayContaining(["flex", "flex-col", "min-w-0", "flex-1"]));
    expect(firstLine.firstElementChild).toBe(real);
    // The catalog name, the badge and the column count share the second line, not the real name's.
    const secondLine = catalogName.parentElement as HTMLElement;
    expect(secondLine.parentElement).toBe(firstLine);
    expect(secondLine).not.toBe(firstLine);
    expect(secondLine.contains(within(row).getByText(t("sidebar.data.row.geoBadge")))).toBe(true);
    expect(secondLine.contains(within(row).getByText(tp("sidebar.data.row.columns", 10)))).toBe(true);
    expect(catalogName.className).not.toContain("max-w-[45%]");
  });

  it("shows the plain catalog name next to a catalog table's real name", () => {
    dataStoreApi.setState({
      tables: [table("estados_2", { columns: catalogColumns("estados") }), table("ventas")],
    });
    renderPanel();
    const row = screen.getByRole("button", { name: /^estados_2/ });
    expect(within(row).getByText("Estados de México (geometría)")).toBeInTheDocument();
    const ventas = screen.getByRole("button", { name: /^ventas / });
    for (const entry of hoisted.FIXTURE.entradas) {
      expect(within(ventas).queryByText(entry.nombre)).toBeNull();
    }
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
