import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { DAGNode } from "@/engine/types";
import type { ColumnInfo } from "@/types/nodes";
import type { DataTable } from "@/types/data";
import type { CatalogManifest } from "@/lib/catalogoDatos";
import FromNodeBody from "./FromNode";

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
        origenGeometria: "No declarado en la plantilla.",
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
  const updateNodeConfig = vi.fn();
  const uploadFile = vi.fn<(file: File) => Promise<DataTable>>();
  const refreshTables = vi.fn(async () => {});
  const store: { tables: DataTable[] } = { tables: [{ name: "juegos", columns: [], rowCount: 0 }] };
  return { FIXTURE, updateNodeConfig, uploadFile, refreshTables, store };
});

vi.mock("@/stores/dagStore", () => ({
  useDagStore: (sel: (s: unknown) => unknown) => sel({ updateNodeConfig: hoisted.updateNodeConfig }),
}));
vi.mock("@/stores/dataStore", () => ({
  useDataStore: (sel: (s: unknown) => unknown) =>
    sel({ tables: hoisted.store.tables, uploadFile: hoisted.uploadFile, refreshTables: hoisted.refreshTables }),
  dataStoreApi: { getState: () => ({ tables: hoisted.store.tables }) },
}));
vi.mock("@/hooks/useCatalogManifest", () => ({
  useCatalogManifest: () => ({ status: "ready", manifest: hoisted.FIXTURE, retry: vi.fn() }),
}));

const node = {
  id: "n1",
  type: "from",
  config: { tableName: "juegos", filters: [] },
  inputIds: [],
  status: "success",
  pageId: "p",
  result: {
    columns: Array.from({ length: 7 }, (_, i) => ({ name: `c${i}`, type: "VARCHAR", nullable: true })),
    rows: Array.from({ length: 16 }, (_, i) => Object.fromEntries(Array.from({ length: 7 }, (_, c) => [`c${c}`, `${i}`]))),
    totalRows: 16,
    sql: "",
  },
} as unknown as DAGNode;

describe("FromNode", () => {
  it("renders one single rows/columns footer", () => {
    const { container } = render(<FromNodeBody node={node} />);
    expect(screen.getAllByText(/filas/)).toHaveLength(1);
    expect(screen.getAllByText(/columnas/)).toHaveLength(1);
    expect(screen.getByText("Mostrando 8 de 16 filas")).toBeInTheDocument();
    expect(container.textContent).not.toMatch(/rows|columns/);
  });

  it("labels the table select in Spanish", () => {
    render(<FromNodeBody node={node} />);
    expect(screen.getByLabelText("Tabla de origen")).toHaveValue("juegos");
  });
});

describe("FromNode catalog", () => {
  const INDICADOR = "Indicador por estado, año y sexo";
  const ESTADOS = "Estados de México (geometría)";
  const catalogColumns = (id: string): ColumnInfo[] =>
    hoisted.FIXTURE.entradas
      .find((e) => e.id === id)!
      .columnas.map((c) => ({ name: c.nombre, type: c.tipo === "texto" ? "VARCHAR" : "BIGINT", nullable: true }));
  const okResponse = () => ({ ok: true, status: 200, blob: async () => new Blob(["a\n1\n"]) });
  const select = () => screen.getByLabelText("Tabla de origen") as HTMLSelectElement;
  const loadButton = () =>
    screen.queryByRole("button", { name: `Cargar del catálogo «${INDICADOR}» y usarla en este paso` });
  const groupOptions = (container: HTMLElement) =>
    Array.from(container.querySelectorAll('optgroup[label="Catálogo de datos"] option')).map((o) => [
      o.getAttribute("value"),
      o.textContent,
    ]);

  beforeEach(() => {
    hoisted.updateNodeConfig.mockReset();
    hoisted.uploadFile.mockReset();
    hoisted.refreshTables.mockReset(); // also drops an unused mockImplementationOnce (Vitest 4 keeps the vi.fn body)
    hoisted.store.tables = [{ name: "juegos", columns: [], rowCount: 0 }];
    vi.stubGlobal("fetch", vi.fn(async () => okResponse()));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    hoisted.store.tables = [{ name: "juegos", columns: [], rowCount: 0 }];
  });

  it("offers the catalog entries that are not loaded in their own group", () => {
    const { container } = render(<FromNodeBody node={node} />);
    expect(groupOptions(container)).toEqual([
      ["catalogo:estados", ESTADOS],
      ["catalogo:indicador", INDICADOR],
    ]);
  });

  it("shows the plain catalog name next to a loaded catalog table and leaves it out of the group", () => {
    hoisted.store.tables = [
      { name: "juegos", columns: [], rowCount: 0 },
      { name: "estados_2", columns: catalogColumns("estados"), rowCount: 32 },
    ];
    const { container } = render(<FromNodeBody node={node} />);
    expect(screen.getByRole("option", { name: "estados_2 · Estados de México (geometría)" })).toHaveValue("estados_2");
    expect(groupOptions(container)).toEqual([["catalogo:indicador", INDICADOR]]);
  });

  it("choosing a catalog entry only marks it as pending", async () => {
    const user = userEvent.setup();
    render(<FromNodeBody node={node} />);
    await user.selectOptions(select(), "catalogo:indicador");
    expect(hoisted.uploadFile).not.toHaveBeenCalled();
    expect(hoisted.updateNodeConfig).not.toHaveBeenCalled();
    expect(select()).toHaveDisplayValue(INDICADOR);
    expect(screen.getByText(`«${INDICADOR}» está en el catálogo y todavía no en tus datos.`)).toBeInTheDocument();
    expect(loadButton()).toBeInTheDocument();
  });

  it("loads the pending entry with the button and uses it in the step", async () => {
    const user = userEvent.setup();
    let resolveUpload!: (table: DataTable) => void;
    hoisted.uploadFile.mockImplementation(() => new Promise<DataTable>((res) => (resolveUpload = res)));
    render(<FromNodeBody node={node} />);
    await user.selectOptions(select(), "catalogo:indicador");
    await user.click(loadButton()!);

    await waitFor(() => expect(hoisted.uploadFile).toHaveBeenCalledTimes(1));
    expect(screen.getByRole("status")).toHaveTextContent(`Cargando «${INDICADOR}» del catálogo…`);
    expect(select()).not.toHaveAttribute("disabled");
    expect(loadButton()).not.toHaveAttribute("disabled");
    expect(loadButton()).toHaveAttribute("aria-disabled", "true");

    await act(async () =>
      resolveUpload({ name: "indicador_1", columns: catalogColumns("indicador"), rowCount: 465 }),
    );
    await waitFor(() =>
      expect(hoisted.updateNodeConfig).toHaveBeenCalledWith("n1", { tableName: "indicador_1", filters: [] }),
    );
    expect(hoisted.uploadFile).toHaveBeenCalledTimes(1);
    expect(select()).not.toHaveAttribute("disabled");
    expect(loadButton()).toBeNull();
    expect(screen.queryByText(`«${INDICADOR}» está en el catálogo y todavía no en tus datos.`)).toBeNull();
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("keeps the pending entry and shows an alert when the upload fails", async () => {
    const user = userEvent.setup();
    hoisted.uploadFile.mockRejectedValue(new Error("upload failed"));
    render(<FromNodeBody node={node} />);
    await user.selectOptions(select(), "catalogo:indicador");
    await user.click(loadButton()!);

    expect(await screen.findByRole("alert")).toHaveTextContent(
      `No se pudo cargar «${INDICADOR}». Intenta de nuevo.`,
    );
    expect(hoisted.updateNodeConfig).not.toHaveBeenCalled();
    expect(loadButton()).toBeInTheDocument();
  });

  it("moves focus to the table select after a successful load from the focused button", async () => {
    const user = userEvent.setup();
    hoisted.uploadFile.mockResolvedValue({ name: "indicador_1", columns: catalogColumns("indicador"), rowCount: 465 });
    render(<FromNodeBody node={node} />);
    await user.selectOptions(select(), "catalogo:indicador");
    loadButton()!.focus();
    await user.keyboard("{Enter}");
    await waitFor(() =>
      expect(hoisted.updateNodeConfig).toHaveBeenCalledWith("n1", { tableName: "indicador_1", filters: [] }),
    );
    await waitFor(() => expect(loadButton()).toBeNull());
    expect(document.activeElement).toBe(select());
  });

  it("uses the name confirmed against the account's tables, not the upload's own", async () => {
    // Table names are unique across the server: two accounts uploading at once can both be told «indicador».
    const user = userEvent.setup();
    hoisted.uploadFile.mockResolvedValue({ name: "indicador", columns: catalogColumns("indicador"), rowCount: 465 });
    hoisted.refreshTables.mockImplementationOnce(async () => {
      hoisted.store.tables = [
        { name: "juegos", columns: [], rowCount: 0 },
        { name: "indicador_1", columns: catalogColumns("indicador"), rowCount: 465 },
      ];
    });
    render(<FromNodeBody node={node} />);
    await user.selectOptions(select(), "catalogo:indicador");
    await user.click(loadButton()!);
    await waitFor(() =>
      expect(hoisted.updateNodeConfig).toHaveBeenCalledWith("n1", { tableName: "indicador_1", filters: [] }),
    );
    expect(hoisted.updateNodeConfig).toHaveBeenCalledTimes(1);
    expect(hoisted.refreshTables).toHaveBeenCalledTimes(1);
  });

  it("still shows the alert when the upload fails but the refresh brings the table in", async () => {
    const user = userEvent.setup();
    hoisted.uploadFile.mockRejectedValue(new Error("upload failed"));
    hoisted.refreshTables.mockImplementationOnce(async () => {
      hoisted.store.tables = [
        { name: "juegos", columns: [], rowCount: 0 },
        { name: "indicador", columns: catalogColumns("indicador"), rowCount: 465 },
      ];
    });
    render(<FromNodeBody node={node} />);
    await user.selectOptions(select(), "catalogo:indicador");
    loadButton()!.focus();
    await user.keyboard("{Enter}");

    expect(await screen.findByRole("alert")).toHaveTextContent(
      `No se pudo cargar «${INDICADOR}». Intenta de nuevo.`,
    );
    expect(hoisted.updateNodeConfig).not.toHaveBeenCalled();
    expect(loadButton()).toBeNull();
    expect(screen.getByRole("option", { name: `indicador · ${INDICADOR}` })).toBeInTheDocument();
    expect(document.activeElement).toBe(select());

    await user.selectOptions(select(), "indicador");
    expect(hoisted.updateNodeConfig).toHaveBeenCalledWith("n1", { tableName: "indicador", filters: [] });
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("ignores select changes and a second press while the entry is loading", async () => {
    const user = userEvent.setup();
    let resolveUpload!: (table: DataTable) => void;
    hoisted.uploadFile.mockImplementation(() => new Promise<DataTable>((res) => (resolveUpload = res)));
    render(<FromNodeBody node={node} />);
    await user.selectOptions(select(), "catalogo:indicador");
    await user.click(loadButton()!);
    await waitFor(() => expect(hoisted.uploadFile).toHaveBeenCalledTimes(1));
    expect(select()).toHaveAttribute("aria-busy", "true");

    await user.selectOptions(select(), "juegos");
    await user.click(loadButton()!);
    expect(hoisted.updateNodeConfig).not.toHaveBeenCalled();
    expect(select()).toHaveDisplayValue(INDICADOR);

    await act(async () =>
      resolveUpload({ name: "indicador_1", columns: catalogColumns("indicador"), rowCount: 465 }),
    );
    await waitFor(() => expect(hoisted.updateNodeConfig).toHaveBeenCalledTimes(1));
    expect(hoisted.updateNodeConfig).toHaveBeenCalledWith("n1", { tableName: "indicador_1", filters: [] });
    expect(hoisted.uploadFile).toHaveBeenCalledTimes(1);
    expect(select()).not.toHaveAttribute("aria-busy");
  });

  it("drops the pending entry when it gets loaded elsewhere", async () => {
    const user = userEvent.setup();
    const { rerender } = render(<FromNodeBody node={node} />);
    await user.selectOptions(select(), "catalogo:indicador");
    expect(loadButton()).toBeInTheDocument();
    hoisted.store.tables = [
      { name: "juegos", columns: [], rowCount: 0 },
      { name: "indicador", columns: catalogColumns("indicador"), rowCount: 465 },
    ];
    rerender(<FromNodeBody node={node} />);
    expect(loadButton()).toBeNull();
    expect(screen.queryByText(`«${INDICADOR}» está en el catálogo y todavía no en tus datos.`)).toBeNull();
    expect(select()).toHaveValue("juegos");
  });

  it("does not bring the pending entry back when its table, loaded elsewhere, is deleted later", async () => {
    const user = userEvent.setup();
    const { rerender } = render(<FromNodeBody node={node} />);
    await user.selectOptions(select(), "catalogo:indicador");
    hoisted.store.tables = [
      { name: "juegos", columns: [], rowCount: 0 },
      { name: "indicador", columns: catalogColumns("indicador"), rowCount: 465 },
    ];
    rerender(<FromNodeBody node={node} />);
    expect(loadButton()).toBeNull();
    // The table is deleted: the entry is back in the catalog group, but not pending.
    hoisted.store.tables = [{ name: "juegos", columns: [], rowCount: 0 }];
    rerender(<FromNodeBody node={node} />);
    expect(loadButton()).toBeNull();
    expect(screen.queryByText(`«${INDICADOR}» está en el catálogo y todavía no en tus datos.`)).toBeNull();
    expect(screen.getByRole("option", { name: INDICADOR })).toHaveValue("catalogo:indicador");
    expect(select()).toHaveValue("juegos");
    expect(hoisted.updateNodeConfig).not.toHaveBeenCalled();
    expect(hoisted.uploadFile).not.toHaveBeenCalled();
  });

  it("after a failed load whose table came in anyway, deleting that table does not bring the pending entry back", async () => {
    const user = userEvent.setup();
    hoisted.uploadFile.mockRejectedValue(new Error("upload failed"));
    hoisted.refreshTables.mockImplementationOnce(async () => {
      hoisted.store.tables = [
        { name: "juegos", columns: [], rowCount: 0 },
        { name: "indicador", columns: catalogColumns("indicador"), rowCount: 465 },
      ];
    });
    const { rerender } = render(<FromNodeBody node={node} />);
    await user.selectOptions(select(), "catalogo:indicador");
    await user.click(loadButton()!);
    await screen.findByRole("alert");
    expect(loadButton()).toBeNull();
    hoisted.store.tables = [{ name: "juegos", columns: [], rowCount: 0 }];
    rerender(<FromNodeBody node={node} />);
    expect(loadButton()).toBeNull();
    expect(select()).toHaveValue("juegos");
    expect(hoisted.updateNodeConfig).not.toHaveBeenCalled();
  });

  it("the load button's accessible name starts with its visible text", async () => {
    const user = userEvent.setup();
    render(<FromNodeBody node={node} />);
    await user.selectOptions(select(), "catalogo:indicador");
    const button = loadButton()!;
    expect(button).toHaveTextContent("Cargar del catálogo");
    expect(button).toHaveAccessibleName(`Cargar del catálogo «${INDICADOR}» y usarla en este paso`);
  });

  it("reads the tables when the button is pressed, not when the step was drawn", async () => {
    const user = userEvent.setup();
    render(<FromNodeBody node={node} />);
    await user.selectOptions(select(), "catalogo:indicador");
    // Loaded elsewhere after the last render (no re-render yet).
    hoisted.store.tables = [
      { name: "juegos", columns: [], rowCount: 0 },
      { name: "indicador_4", columns: catalogColumns("indicador"), rowCount: 465 },
    ];
    await user.click(loadButton()!);
    await waitFor(() =>
      expect(hoisted.updateNodeConfig).toHaveBeenCalledWith("n1", { tableName: "indicador_4", filters: [] }),
    );
    expect(hoisted.uploadFile).not.toHaveBeenCalled();
  });

  it("choosing an account table after a pending entry uses that table", async () => {
    const user = userEvent.setup();
    render(<FromNodeBody node={node} />);
    await user.selectOptions(select(), "catalogo:indicador");
    await user.selectOptions(select(), "juegos");
    expect(hoisted.updateNodeConfig).toHaveBeenCalledWith("n1", { tableName: "juegos", filters: [] });
    expect(loadButton()).toBeNull();
    expect(screen.queryByText(`«${INDICADOR}» está en el catálogo y todavía no en tus datos.`)).toBeNull();
    expect(hoisted.uploadFile).not.toHaveBeenCalled();
  });
});
