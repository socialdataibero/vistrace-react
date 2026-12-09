import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ColumnInfo } from "@/types/nodes";
import type { DataTable } from "@/types/data";
import {
  CATALOG_BASE_URL,
  CatalogDownloadError,
  catalogEntriesNotLoaded,
  catalogEntryKind,
  fetchCatalogManifest,
  filterCatalogEntries,
  findCatalogEntryForTable,
  findLoadedCatalogTable,
  loadCatalogEntry,
  loadCatalogEntryOnce,
  matchesCatalogColumns,
  parseCatalogManifest,
  type CatalogEntry,
  type CatalogManifest,
} from "./catalogoDatos";

afterEach(() => vi.unstubAllGlobals());

const ESTADOS_COLS = ["cve_ent", "entidad", "iso", "corto", "region", "col", "fila", "lon", "lat", "geometry"];
const INDICADOR_COLS = ["cve_ent", "entidad", "region", "anio", "sexo", "num", "den", "pct", "ee", "casos"];

function fixture(): CatalogManifest {
  return {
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
        bytes: 186209,
        sha256: "a".repeat(64),
        geometria: true,
        fuentes: ["src/data/muestra/entidades.geojson", "src/components/geografia.js"],
        origenGeometria: "No declarado en la plantilla.",
        columnas: ESTADOS_COLS.map((nombre) => ({
          nombre,
          tipo: nombre === "geometry" ? "geometria" : nombre === "lon" || nombre === "lat" ? "decimal" : "texto",
          unidad: null,
        })),
        notas: ["La geometría es texto GeoJSON: en el código usa JSON.parse(d.geometry)."],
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
        bytes: 31635,
        sha256: "b".repeat(64),
        geometria: false,
        fuentes: ["src/data/muestra/indicador.csv"],
        origenGeometria: null,
        columnas: INDICADOR_COLS.map((nombre) => ({ nombre, tipo: "entero", unidad: null })),
        notas: [],
      },
    ],
  };
}

const realManifest = (): CatalogManifest =>
  parseCatalogManifest(JSON.parse(readFileSync(path.join(process.cwd(), "public/catalogo/manifest.json"), "utf8")));

const cols = (names: string[]): ColumnInfo[] => names.map((name) => ({ name, type: "VARCHAR", nullable: true }));
const table = (name: string, names: string[]): DataTable => ({ name, columns: cols(names), rowCount: 1 });

const estados = (): CatalogEntry => fixture().entradas[0];
const indicador = (): CatalogEntry => fixture().entradas[1];

function okResponse(body = "x") {
  return { ok: true, status: 200, blob: async () => new Blob([body]) } as unknown as Response;
}

function deferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe("parseCatalogManifest", () => {
  it("accepts a 2-entry fixture", () => {
    const m = parseCatalogManifest(fixture());
    expect(m.version).toBe(1);
    expect(m.entradas.map((e) => e.id)).toEqual(["estados", "indicador"]);
    expect(m.entradas[0].columnas).toHaveLength(10);
  });

  it("rejects a missing columnas", () => {
    const m = fixture() as unknown as { entradas: Record<string, unknown>[] };
    delete m.entradas[1].columnas;
    expect(() => parseCatalogManifest(m)).toThrow(/^invalid catalog manifest: /);
  });

  it("rejects the id «Estados»", () => {
    const m = fixture();
    m.entradas[0].id = "Estados";
    m.entradas[0].archivo = "Estados.geojson";
    expect(() => parseCatalogManifest(m)).toThrow(/^invalid catalog manifest: /);
  });

  it("rejects archivo different from `${id}.${formato}`", () => {
    const m = fixture();
    m.entradas[1].archivo = "indicador.geojson";
    expect(() => parseCatalogManifest(m)).toThrow(/^invalid catalog manifest: /);
  });

  it("accepts a column of type «fecha» (an ISO date that DuckDB reads as DATE)", () => {
    const m = fixture();
    m.entradas[1].columnas[0] = { nombre: "fecha", tipo: "fecha", unidad: "día (AAAA-MM-DD)" };
    expect(parseCatalogManifest(m).entradas[1].columnas[0].tipo).toBe("fecha");
  });

  it("rejects an unknown column type", () => {
    const m = fixture() as unknown as { entradas: { columnas: { tipo: string }[] }[] };
    m.entradas[1].columnas[0].tipo = "fechahora";
    expect(() => parseCatalogManifest(m)).toThrow(/^invalid catalog manifest: entradas\[1\]\.columnas\[0\]\.tipo$/);
  });

  it("rejects duplicate ids", () => {
    const m = fixture();
    m.entradas[1] = { ...m.entradas[0] };
    expect(() => parseCatalogManifest(m)).toThrow(/^invalid catalog manifest: /);
  });

  it("rejects version 2", () => {
    expect(() => parseCatalogManifest({ ...fixture(), version: 2 })).toThrow(/^invalid catalog manifest: /);
  });

  it("rejects things that are not a manifest", () => {
    expect(() => parseCatalogManifest(null)).toThrow(/^invalid catalog manifest: /);
    expect(() => parseCatalogManifest([])).toThrow(/^invalid catalog manifest: /);
  });
});

describe("fetchCatalogManifest", () => {
  it("GETs the manifest with no-cache and parses it", async () => {
    const fetchImpl = vi.fn(async () => ({ ok: true, status: 200, json: async () => fixture() }) as unknown as Response);
    const m = await fetchCatalogManifest(fetchImpl as unknown as typeof fetch);
    expect(fetchImpl).toHaveBeenCalledWith(`${CATALOG_BASE_URL}/manifest.json`, { cache: "no-cache" });
    expect(m.entradas).toHaveLength(2);
  });

  it("maps a failed status and a rejected fetch to CatalogDownloadError", async () => {
    const notOk = vi.fn(async () => ({ ok: false, status: 500 }) as unknown as Response);
    await expect(fetchCatalogManifest(notOk as unknown as typeof fetch)).rejects.toMatchObject({
      name: "CatalogDownloadError",
      status: 500,
      file: "manifest.json",
    });
    const rejected = vi.fn(async () => {
      throw new TypeError("offline");
    });
    const err = await fetchCatalogManifest(rejected as unknown as typeof fetch).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(CatalogDownloadError);
    expect(err).toMatchObject({ status: 0, file: "manifest.json" });
  });
});

describe("matchesCatalogColumns", () => {
  it("ignores order", () => {
    expect(matchesCatalogColumns(estados(), cols([...ESTADOS_COLS].reverse()))).toBe(true);
  });
  it("fails on one extra or one missing column", () => {
    expect(matchesCatalogColumns(estados(), cols([...ESTADOS_COLS, "extra"]))).toBe(false);
    expect(matchesCatalogColumns(estados(), cols(ESTADOS_COLS.slice(1)))).toBe(false);
  });
  it("is case-sensitive", () => {
    expect(matchesCatalogColumns(estados(), cols(["Cve_ent", ...ESTADOS_COLS.slice(1)]))).toBe(false);
  });
});

describe("findLoadedCatalogTable", () => {
  it("applies the «already loaded» rule", () => {
    const e = estados();
    const exact = table("estados", ESTADOS_COLS);
    expect(findLoadedCatalogTable(e, [exact])).toBe(exact);
    const s3 = table("estados_3", ESTADOS_COLS);
    expect(findLoadedCatalogTable(e, [s3])).toBe(s3);
    expect(findLoadedCatalogTable(e, [table("estados_2", INDICADOR_COLS)])).toBeNull();
    expect(findLoadedCatalogTable(e, [table("estados_indicadores", ESTADOS_COLS)])).toBeNull();
    const s4 = table("estados_4", ESTADOS_COLS);
    const s2 = table("estados_2", ESTADOS_COLS);
    expect(findLoadedCatalogTable(e, [s4, s2, exact])).toBe(exact);
    expect(findLoadedCatalogTable(e, [s4, s2])).toBe(s2);
    expect(findLoadedCatalogTable(e, [table("estados_10", ESTADOS_COLS), table("estados_9", ESTADOS_COLS)])?.name).toBe(
      "estados_9",
    );
  });
});

describe("findCatalogEntryForTable", () => {
  it("returns the entry under the same rule, or null", () => {
    const m = fixture();
    expect(findCatalogEntryForTable(m, table("estados_2", ESTADOS_COLS))?.id).toBe("estados");
    expect(findCatalogEntryForTable(m, table("indicador", INDICADOR_COLS))?.id).toBe("indicador");
    expect(findCatalogEntryForTable(m, table("ventas", ESTADOS_COLS))).toBeNull();
    expect(findCatalogEntryForTable(m, table("estados", INDICADOR_COLS))).toBeNull();
  });
});

describe("catalogEntriesNotLoaded", () => {
  it("keeps manifest order and drops loaded entries", () => {
    const m = realManifest();
    const all = catalogEntriesNotLoaded(m, []);
    expect(all.map((e) => e.id)).toEqual(m.entradas.map((e) => e.id));
    const pisa = m.entradas.find((e) => e.id === "pisa")!;
    const est = m.entradas.find((e) => e.id === "estados")!;
    const loaded = [
      table("pisa", pisa.columnas.map((c) => c.nombre)),
      table("estados_1", est.columnas.map((c) => c.nombre)),
    ];
    const rest = catalogEntriesNotLoaded(m, loaded).map((e) => e.id);
    expect(rest).toEqual(m.entradas.map((e) => e.id).filter((id) => id !== "pisa" && id !== "estados"));
  });
});

describe("loadCatalogEntry", () => {
  it("reuses a loaded table without any request", async () => {
    const loaded = table("estados_3", ESTADOS_COLS);
    const fetchImpl = vi.fn();
    const uploadFile = vi.fn();
    const r = await loadCatalogEntry(estados(), {
      getTables: () => [loaded],
      uploadFile,
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    expect(r).toEqual({ table: loaded, reused: true });
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(uploadFile).not.toHaveBeenCalled();
  });

  it("downloads and uploads a geojson entry with its plain file name", async () => {
    const created = table("estados_2", ESTADOS_COLS);
    const fetchImpl = vi.fn(async () => okResponse("{}"));
    const uploadFile = vi.fn<(file: File) => Promise<DataTable>>(async () => created);
    const r = await loadCatalogEntry(estados(), {
      getTables: () => [],
      uploadFile,
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect((fetchImpl.mock.calls[0] as unknown[])[0]).toBe("/catalogo/estados.geojson");
    expect(uploadFile).toHaveBeenCalledTimes(1);
    const file = uploadFile.mock.calls[0][0];
    expect(file).toBeInstanceOf(File);
    expect(file.name).toBe("estados.geojson");
    expect(file.type).toBe("application/geo+json");
    expect(r).toEqual({ table: created, reused: false });
  });

  it("uploads a csv entry as text/csv", async () => {
    const created = table("indicador", INDICADOR_COLS);
    const fetchImpl = vi.fn(async () => okResponse("a\n1\n"));
    const uploadFile = vi.fn<(file: File) => Promise<DataTable>>(async () => created);
    const r = await loadCatalogEntry(indicador(), {
      getTables: () => [],
      uploadFile,
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    expect((fetchImpl.mock.calls[0] as unknown[])[0]).toBe("/catalogo/indicador.csv");
    const file = uploadFile.mock.calls[0][0];
    expect(file.name).toBe("indicador.csv");
    expect(file.type).toBe("text/csv");
    expect(r).toEqual({ table: created, reused: false });
  });

  it("uses the global fetch when no fetchImpl is given", async () => {
    const created = table("indicador", INDICADOR_COLS);
    const globalFetch = vi.fn(async () => okResponse());
    vi.stubGlobal("fetch", globalFetch);
    const r = await loadCatalogEntry(indicador(), { getTables: () => [], uploadFile: async () => created });
    expect(globalFetch).toHaveBeenCalledTimes(1);
    expect(r.table).toBe(created);
  });

  it("maps download failures to CatalogDownloadError and never uploads", async () => {
    const uploadFile = vi.fn();
    const notFound = vi.fn(async () => ({ ok: false, status: 404 }) as unknown as Response);
    const e404 = await loadCatalogEntry(estados(), {
      getTables: () => [],
      uploadFile,
      fetchImpl: notFound as unknown as typeof fetch,
    }).catch((e: unknown) => e);
    expect(e404).toBeInstanceOf(CatalogDownloadError);
    expect(e404).toMatchObject({ status: 404, file: "estados.geojson" });

    const offline = vi.fn(async () => {
      throw new TypeError("Failed to fetch");
    });
    const e0 = await loadCatalogEntry(estados(), {
      getTables: () => [],
      uploadFile,
      fetchImpl: offline as unknown as typeof fetch,
    }).catch((e: unknown) => e);
    expect(e0).toBeInstanceOf(CatalogDownloadError);
    expect(e0).toMatchObject({ status: 0, file: "estados.geojson" });
    expect(uploadFile).not.toHaveBeenCalled();
  });

  it("refreshes the tables after a failed upload and rethrows the same error", async () => {
    const e = new Error("upload failed");
    const refreshTables = vi.fn(async () => {});
    const err = await loadCatalogEntry(estados(), {
      getTables: () => [],
      uploadFile: async () => {
        throw e;
      },
      refreshTables,
      fetchImpl: (async () => okResponse()) as unknown as typeof fetch,
    }).catch((x: unknown) => x);
    expect(err).toBe(e);
    expect(refreshTables).toHaveBeenCalledTimes(1);
  });

  it("rethrows the upload error also when refreshTables itself rejects", async () => {
    const e = new Error("upload failed");
    const refreshTables = vi.fn(async () => {
      throw new Error("refresh failed");
    });
    const err = await loadCatalogEntry(estados(), {
      getTables: () => [],
      uploadFile: async () => {
        throw e;
      },
      refreshTables,
      fetchImpl: (async () => okResponse()) as unknown as typeof fetch,
    }).catch((x: unknown) => x);
    expect(err).toBe(e);
    expect(refreshTables).toHaveBeenCalledTimes(1);
  });
});

/** Table names are unique across the whole server: when two accounts upload the same file at once, the upload's own
 *  response can carry the other account's name. The loader confirms the name against the account's refreshed tables. */
describe("loadCatalogEntry confirms the uploaded name", () => {
  function confirmDeps(uploaded: DataTable, refreshed: DataTable[] | Error) {
    let tables: DataTable[] = [];
    const refreshTables = vi.fn(async () => {
      if (refreshed instanceof Error) throw refreshed;
      tables = refreshed;
    });
    const uploadFile = vi.fn(async () => {
      tables = [uploaded];
      return uploaded;
    });
    const fetchImpl = vi.fn(async () => okResponse());
    return {
      deps: { getTables: () => tables, uploadFile, refreshTables, fetchImpl: fetchImpl as unknown as typeof fetch },
      refreshTables,
      fetchImpl,
    };
  }

  it("returns «estados_1» when the upload said «estados» but the account's table is «estados_1»", async () => {
    const { deps, refreshTables, fetchImpl } = confirmDeps(table("estados", ESTADOS_COLS), [
      table("estados_1", ESTADOS_COLS),
    ]);
    const r = await loadCatalogEntry(estados(), deps);
    expect(r.reused).toBe(false);
    expect(r.table.name).toBe("estados_1");
    expect(refreshTables).toHaveBeenCalledTimes(1);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("keeps the name when the refreshed tables hold the same one", async () => {
    const { deps, refreshTables } = confirmDeps(table("estados", ESTADOS_COLS), [table("estados", ESTADOS_COLS)]);
    const r = await loadCatalogEntry(estados(), deps);
    expect(r).toMatchObject({ table: { name: "estados" }, reused: false });
    expect(refreshTables).toHaveBeenCalledTimes(1);
  });

  it("returns the upload's table when the refresh rejects", async () => {
    const uploaded = table("estados", ESTADOS_COLS);
    const { deps, refreshTables } = confirmDeps(uploaded, new Error("refresh failed"));
    const r = await loadCatalogEntry(estados(), deps);
    expect(r).toEqual({ table: uploaded, reused: false });
    expect(refreshTables).toHaveBeenCalledTimes(1);
  });

  it("returns the upload's table when the refreshed tables hold none of the entry", async () => {
    const uploaded = table("estados", ESTADOS_COLS);
    const { deps } = confirmDeps(uploaded, [table("ventas", ["a"])]);
    expect(await loadCatalogEntry(estados(), deps)).toEqual({ table: uploaded, reused: false });
  });

  it("skips a same-named table with other columns: «estados_2» has the entry's columns", async () => {
    const { deps } = confirmDeps(table("estados", ESTADOS_COLS), [
      table("estados", INDICADOR_COLS),
      table("estados_2", ESTADOS_COLS),
    ]);
    const r = await loadCatalogEntry(estados(), deps);
    expect(r).toMatchObject({ table: { name: "estados_2" }, reused: false });
  });

  it("loadCatalogEntryOnce shares one load and one refresh, and both callers get the confirmed name", async () => {
    const { deps, refreshTables } = confirmDeps(table("estados", ESTADOS_COLS), [table("estados_1", ESTADOS_COLS)]);
    const [r1, r2] = await Promise.all([loadCatalogEntryOnce(estados(), deps), loadCatalogEntryOnce(estados(), deps)]);
    expect(r1).toBe(r2);
    expect(r1.table.name).toBe("estados_1");
    expect(deps.uploadFile).toHaveBeenCalledTimes(1);
    expect(refreshTables).toHaveBeenCalledTimes(1);
  });
});

describe("loadCatalogEntryOnce", () => {
  it("shares one pending load per entry id and starts a new one after it settles", async () => {
    const created = table("estados", ESTADOS_COLS);
    const gate = deferred<DataTable>();
    const uploadFile = vi.fn(() => gate.promise);
    const deps = {
      getTables: () => [] as DataTable[],
      uploadFile,
      fetchImpl: (async () => okResponse()) as unknown as typeof fetch,
    };
    const p1 = loadCatalogEntryOnce(estados(), deps);
    const p2 = loadCatalogEntryOnce(estados(), deps);
    expect(p2).toBe(p1);
    gate.resolve(created);
    const [r1, r2] = await Promise.all([p1, p2]);
    expect(r1).toBe(r2);
    expect(r1).toEqual({ table: created, reused: false });
    expect(uploadFile).toHaveBeenCalledTimes(1);

    const p3 = loadCatalogEntryOnce(estados(), { ...deps, uploadFile: vi.fn(async () => created) });
    expect(p3).not.toBe(p1);
    await p3;
  });

  it("removes a failed load so the next call starts again", async () => {
    const e = new Error("boom");
    const deps = {
      getTables: () => [] as DataTable[],
      uploadFile: vi.fn(async (): Promise<DataTable> => {
        throw e;
      }),
      fetchImpl: (async () => okResponse()) as unknown as typeof fetch,
    };
    await expect(loadCatalogEntryOnce(indicador(), deps)).rejects.toBe(e);
    await expect(loadCatalogEntryOnce(indicador(), deps)).rejects.toBe(e);
    expect(deps.uploadFile).toHaveBeenCalledTimes(2);
  });

  it("reads getTables at call time: a later call reuses the uploaded table", async () => {
    let tables: DataTable[] = [];
    const created = table("estados", ESTADOS_COLS);
    const uploadFile = vi.fn(async () => {
      tables = [created];
      return created;
    });
    const deps = {
      getTables: () => tables,
      uploadFile,
      fetchImpl: (async () => okResponse()) as unknown as typeof fetch,
    };
    expect(await loadCatalogEntryOnce(estados(), deps)).toEqual({ table: created, reused: false });
    expect(await loadCatalogEntryOnce(estados(), deps)).toEqual({ table: created, reused: true });
    expect(uploadFile).toHaveBeenCalledTimes(1);
  });
});

describe("filterCatalogEntries", () => {
  it("returns every entry for an empty or blank query", () => {
    const m = realManifest();
    expect(filterCatalogEntries(m.entradas, "")).toEqual(m.entradas);
    expect(filterCatalogEntries(m.entradas, "  ")).toEqual(m.entradas);
  });
  it("matches id or nombre, lower-cased, in manifest order", () => {
    const m = realManifest();
    expect(filterCatalogEntries(m.entradas, "ESTADOS").map((e) => e.id)).toEqual([
      "estados",
      "estados_indicadores",
      "migracion",
    ]);
    expect(filterCatalogEntries(m.entradas, "geometría").map((e) => e.id)).toEqual(["estados", "paises"]);
    expect(filterCatalogEntries(m.entradas, "zzz")).toEqual([]);
  });
});

describe("catalogEntryKind", () => {
  const base = { geometria: false, procedencia: "" } as CatalogEntry;
  it("is «geometria» for a geometry entry, whatever its provenance", () => {
    expect(catalogEntryKind({ ...base, geometria: true, procedencia: "Datos de muestra (sintéticos); x." })).toBe("geometria");
  });
  it("is «muestra» when the provenance starts with «Datos de muestra»", () => {
    expect(catalogEntryKind({ ...base, procedencia: "Datos de muestra (sintéticos); archivo: a.csv." })).toBe("muestra");
  });
  it("is «concepto» for any other non-geometry entry", () => {
    expect(catalogEntryKind({ ...base, procedencia: "Diagrama de concepto tomado de la página de la galería." })).toBe("concepto");
  });
});
