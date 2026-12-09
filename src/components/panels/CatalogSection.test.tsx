import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { t, tp } from "@/i18n";
import { dataStoreApi } from "@/stores/dataStore";
import type { ColumnInfo } from "@/types/nodes";
import type { DataTable } from "@/types/data";
import type { CatalogManifest } from "@/lib/catalogoDatos";
import type { CatalogManifestState } from "@/hooks/useCatalogManifest";
import { humanizeError } from "@/lib/errorMessages";
import CatalogSection from "./CatalogSection";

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
  const retry = vi.fn();
  const state: { current: CatalogManifestState } = { current: { status: "ready", manifest: FIXTURE } };
  return { FIXTURE, retry, state };
});

vi.mock("@/hooks/useCatalogManifest", () => ({
  useCatalogManifest: () => ({ ...hoisted.state.current, retry: hoisted.retry }),
}));

const { FIXTURE, retry } = hoisted;
const ESTADOS = FIXTURE.entradas[0];
const ESTADOS_NAME = ESTADOS.nombre;

const asColumns = (id: string): ColumnInfo[] =>
  FIXTURE.entradas
    .find((e) => e.id === id)!
    .columnas.map((c) => ({ name: c.nombre, type: c.tipo === "texto" ? "VARCHAR" : "BIGINT", nullable: true }));

const catalogTable = (name: string, id: string): DataTable => ({ name, columns: asColumns(id), rowCount: 32 });

const okResponse = () => ({ ok: true, status: 200, blob: async () => new Blob(["{}"]) });

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function renderSection(props: Partial<React.ComponentProps<typeof CatalogSection>> = {}) {
  const onAddFromNode = vi.fn();
  const view = render(<CatalogSection onAddFromNode={onAddFromNode} defaultOpen search="" {...props} />);
  return { ...view, onAddFromNode };
}

const addButton = (name: string) =>
  screen.getByRole("button", { name: t("sidebar.data.catalog.addLabel", { name }) });

beforeEach(() => {
  retry.mockClear();
  hoisted.state.current = { status: "ready", manifest: FIXTURE };
  dataStoreApi.setState({ tables: [] });
});

afterEach(() => {
  vi.unstubAllGlobals();
  dataStoreApi.setState({ tables: [] });
});

describe("CatalogSection", () => {
  it("lists the catalog entries when open by default", () => {
    const { container } = renderSection();
    const heading = screen.getByRole("heading", { name: t("sidebar.data.catalog.heading") });
    expect(heading.textContent).toBe("Catálogo de datos");

    const items = container.querySelectorAll("li[data-catalogo-id]");
    expect(items).toHaveLength(2);
    const estados = container.querySelector('li[data-catalogo-id="estados"]') as HTMLElement;
    const indicador = container.querySelector('li[data-catalogo-id="indicador"]') as HTMLElement;

    expect(container.querySelectorAll("[data-catalogo-geo]")).toHaveLength(1);
    expect(estados.querySelector("[data-catalogo-geo]")).not.toBeNull();
    expect(indicador.querySelector("[data-catalogo-geo]")).toBeNull();

    expect(estados.querySelector('[data-catalogo-etiqueta="geometria"]')).toHaveTextContent("Geometría de referencia");
    expect(indicador.querySelector('[data-catalogo-etiqueta="muestra"]')).toHaveTextContent("Datos de muestra");

    expect(
      within(estados).getByText(tp("sidebar.data.catalog.meta", 32, { clave: "cve_ent (1–32)" })),
    ).toBeInTheDocument();
    const origin = t("sidebar.data.catalog.geometryOrigin", { origin: "No declarado en la plantilla." });
    expect(within(estados).getByText(origin)).toBeInTheDocument();
    expect(within(indicador).queryByText(/Origen de la geometría/)).toBeNull();

    for (const entry of FIXTURE.entradas) {
      expect(addButton(entry.nombre)).toBeInTheDocument();
    }
  });

  it("starts collapsed without defaultOpen and points aria-controls at the body only when open", async () => {
    const user = userEvent.setup();
    const { container } = renderSection({ defaultOpen: false });
    const toggle = screen.getByRole("button", { name: t("sidebar.data.catalog.heading") });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(toggle).not.toHaveAttribute("aria-controls");
    expect(container.querySelector("ul")).toBeNull();

    await user.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(container.querySelectorAll("li[data-catalogo-id]")).toHaveLength(2);
    const id = toggle.getAttribute("aria-controls");
    expect(id).toBeTruthy();
    expect(document.getElementById(id as string)).not.toBeNull();
  });

  it("uploads a catalog entry that is not loaded and opens it as a step", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn(async () => okResponse());
    vi.stubGlobal("fetch", fetchMock);
    const upload = deferred<DataTable>();
    const uploadFile = vi.fn(() => upload.promise);
    dataStoreApi.setState({ tables: [], uploadFile });

    const { onAddFromNode } = renderSection();
    const status = screen.getByRole("status");
    expect(status).toHaveTextContent("");

    const clicked = addButton(ESTADOS_NAME);
    await user.click(clicked);
    await waitFor(() => expect(uploadFile).toHaveBeenCalledTimes(1));

    const buttons = FIXTURE.entradas.map((e) => addButton(e.nombre));
    for (const button of buttons) {
      expect(button).toHaveAttribute("aria-disabled", "true");
      expect(button).not.toHaveAttribute("disabled");
    }
    expect(clicked).toHaveTextContent(t("sidebar.data.catalog.adding"));
    expect(document.activeElement).toBe(clicked);
    expect(status).toHaveTextContent("Cargando «Estados de México (geometría)», espera un momento.");

    await user.click(addButton("Indicador por estado, año y sexo"));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(uploadFile).toHaveBeenCalledTimes(1);

    await act(async () => upload.resolve(catalogTable("estados_2", "estados")));
    await waitFor(() => expect(onAddFromNode).toHaveBeenCalledWith("estados_2"));
    expect(onAddFromNode).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(status.textContent).toBe(""));
    expect(clicked).not.toHaveAttribute("aria-disabled");
  });

  it("opens the step with the name confirmed against the account's tables, not the upload's own", async () => {
    // Table names are unique across the server: two accounts uploading at once can both be told «estados».
    const user = userEvent.setup();
    vi.stubGlobal("fetch", vi.fn(async () => okResponse()));
    const uploadFile = vi.fn(async () => catalogTable("estados", "estados"));
    const refreshTables = vi.fn(async () => {
      dataStoreApi.setState({ tables: [catalogTable("estados_1", "estados")] });
    });
    dataStoreApi.setState({ tables: [], uploadFile, refreshTables });

    const { onAddFromNode } = renderSection();
    await user.click(addButton(ESTADOS_NAME));
    await waitFor(() => expect(onAddFromNode).toHaveBeenCalledWith("estados_1"));
    expect(onAddFromNode).toHaveBeenCalledTimes(1);
    expect(refreshTables).toHaveBeenCalledTimes(1);
  });

  it("reuses a catalog table that is already loaded", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn(async () => okResponse());
    vi.stubGlobal("fetch", fetchMock);
    const uploadFile = vi.fn();
    dataStoreApi.setState({ tables: [catalogTable("estados_3", "estados")], uploadFile });

    const { onAddFromNode } = renderSection();
    expect(screen.getByText("Ya está en tus datos como estados_3.")).toBeInTheDocument();
    await user.click(addButton(ESTADOS_NAME));
    await waitFor(() => expect(onAddFromNode).toHaveBeenCalledWith("estados_3"));
    expect(fetchMock).not.toHaveBeenCalled();
    expect(uploadFile).not.toHaveBeenCalled();
  });

  it("shows a dialog when the download fails with a status", async () => {
    const user = userEvent.setup();
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: false, status: 404 })));
    const uploadFile = vi.fn();
    dataStoreApi.setState({ tables: [], uploadFile });

    const { onAddFromNode } = renderSection();
    await user.click(addButton(ESTADOS_NAME));
    const dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveTextContent("No se pudo agregar «Estados de México (geometría)»");
    expect(dialog).toHaveTextContent("No se pudo descargar el archivo del catálogo (404).");
    expect(onAddFromNode).not.toHaveBeenCalled();
    expect(uploadFile).not.toHaveBeenCalled();
  });

  it("shows a dialog when the download fails on the network", async () => {
    const user = userEvent.setup();
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new TypeError("Failed to fetch"))));
    dataStoreApi.setState({ tables: [], uploadFile: vi.fn() });

    const { onAddFromNode } = renderSection();
    await user.click(addButton(ESTADOS_NAME));
    const dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveTextContent("No se pudo agregar «Estados de México (geometría)»");
    expect(dialog).toHaveTextContent("No se pudo descargar el archivo del catálogo: revisa tu conexión.");
    expect(onAddFromNode).not.toHaveBeenCalled();
  });

  it("shows an alert with a retry button when the manifest fails", async () => {
    const user = userEvent.setup();
    hoisted.state.current = { status: "error" };
    renderSection();
    expect(screen.getByRole("alert")).toHaveTextContent("No se pudo cargar el catálogo de datos.");
    await user.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(retry).toHaveBeenCalledTimes(1);
  });

  it("follows the panel's search: opens the section and filters the entries", () => {
    const { container, rerender } = renderSection({ defaultOpen: false, search: "indic" });
    expect(screen.getByRole("button", { name: t("sidebar.data.catalog.heading") })).toHaveAttribute(
      "aria-expanded",
      "true",
    );
    const items = container.querySelectorAll("li[data-catalogo-id]");
    expect(items).toHaveLength(1);
    expect(items[0]).toHaveAttribute("data-catalogo-id", "indicador");

    rerender(<CatalogSection onAddFromNode={vi.fn()} defaultOpen={false} search="zzz" />);
    expect(container.querySelectorAll("li[data-catalogo-id]")).toHaveLength(0);
    expect(screen.getByText("Ninguna tabla del catálogo coincide con «zzz».")).toBeInTheDocument();
  });

  it("shows the intro, the descripcion (not the procedencia) of each entry, and the loading line in Spanish", () => {
    const { container, unmount } = renderSection();
    expect(
      screen.getByText(
        "Tablas listas para probar gráficas y mapas. Las tablas son datos de muestra: no describen a ninguna población real. Las geometrías son límites reales de referencia.",
      ),
    ).toBeInTheDocument();
    for (const entry of FIXTURE.entradas) {
      const item = container.querySelector(`li[data-catalogo-id="${entry.id}"]`) as HTMLElement;
      expect(within(item).getByText(entry.descripcion)).toBeInTheDocument();
      expect(within(item).queryByText(entry.procedencia)).toBeNull();
    }
    unmount();

    hoisted.state.current = { status: "loading" };
    renderSection();
    expect(screen.getByText("Cargando el catálogo…")).toBeInTheDocument();
  });

  it("trims the search in the no-results line", () => {
    renderSection({ search: "  zzz  " });
    expect(screen.getByText("Ninguna tabla del catálogo coincide con «zzz».")).toBeInTheDocument();
  });

  it("marks only the clicked button as busy", async () => {
    const user = userEvent.setup();
    vi.stubGlobal("fetch", vi.fn(async () => okResponse()));
    const upload = deferred<DataTable>();
    dataStoreApi.setState({ tables: [], uploadFile: vi.fn(() => upload.promise) });

    renderSection();
    await user.click(addButton(ESTADOS_NAME));
    await waitFor(() => expect(addButton(ESTADOS_NAME)).toHaveAttribute("aria-busy", "true"));
    expect(addButton("Indicador por estado, año y sexo")).toHaveAttribute("aria-busy", "false");
    await act(async () => upload.resolve(catalogTable("estados_2", "estados")));
  });

  it("explains a failed upload with the humanized error and unlocks the buttons afterwards", async () => {
    const user = userEvent.setup();
    vi.stubGlobal("fetch", vi.fn(async () => okResponse()));
    const failure = new Error("Request failed with status code 500");
    const uploadFile = vi
      .fn<(file: File) => Promise<DataTable>>()
      .mockRejectedValueOnce(failure)
      .mockResolvedValueOnce(catalogTable("estados_2", "estados"));
    dataStoreApi.setState({ tables: [], uploadFile, refreshTables: vi.fn(async () => {}) });

    const { onAddFromNode } = renderSection();
    await user.click(addButton(ESTADOS_NAME));
    const dialog = await screen.findByRole("dialog");
    const { title, hint } = humanizeError(failure);
    expect(title).not.toBe("");
    expect(dialog).toHaveTextContent("No se pudo agregar «Estados de México (geometría)»");
    expect(dialog).toHaveTextContent(hint ? `${title} ${hint}` : title);
    expect(onAddFromNode).not.toHaveBeenCalled();

    await user.click(within(dialog).getByRole("button", { name: t("common.actions.accept") }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    for (const entry of FIXTURE.entradas) {
      expect(addButton(entry.nombre)).not.toHaveAttribute("aria-disabled");
    }
    await user.click(addButton(ESTADOS_NAME));
    await waitFor(() => expect(onAddFromNode).toHaveBeenCalledWith("estados_2"));
    expect(uploadFile).toHaveBeenCalledTimes(2);
  });

  it("writes each entry's whole name, wrapping it instead of cutting it next to the badges", () => {
    const { container } = renderSection();
    for (const entry of FIXTURE.entradas) {
      const item = container.querySelector(`li[data-catalogo-id="${entry.id}"]`) as HTMLElement;
      const name = within(item).getByText(entry.nombre);
      expect(name.className.split(/\s+/)).not.toContain("truncate");
      expect(name.className.split(/\s+/)).toContain("break-words");
      // The tag (and the GEO badge) are not on the name's line.
      const tag = item.querySelector("[data-catalogo-etiqueta]") as HTMLElement;
      expect(name.parentElement?.contains(tag)).toBe(false);
    }
  });

  it("tags a concept diagram table as «Diagrama de concepto», not as sample data", () => {
    const indicador = FIXTURE.entradas[1];
    const concepto = {
      ...indicador,
      id: "diagrama_pobreza",
      archivo: "diagrama_pobreza.csv",
      nombre: "Diagrama de pobreza",
      procedencia: "Diagrama de concepto tomado de la página de la galería src/galeria/conceptos.md; no describe a ninguna población.",
    };
    hoisted.state.current = { status: "ready", manifest: { ...FIXTURE, entradas: [concepto] } };
    const { container } = renderSection();
    const item = container.querySelector('li[data-catalogo-id="diagrama_pobreza"]') as HTMLElement;
    expect(item.querySelector('[data-catalogo-etiqueta="concepto"]')).toHaveTextContent("Diagrama de concepto");
    expect(within(item).queryByText("Datos de muestra")).toBeNull();
  });

  it("has no title attributes", () => {
    dataStoreApi.setState({ tables: [catalogTable("estados_3", "estados")] });
    const { container } = renderSection();
    expect(container.querySelectorAll("[title]")).toHaveLength(0);
  });
});
