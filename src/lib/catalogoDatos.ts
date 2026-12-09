import type { DataTable } from "@/types/data";

export const CATALOG_BASE_URL = "/catalogo";

/** `fecha`: an ISO date (AAAA-MM-DD) in the file, which DuckDB's read_csv types as DATE. */
export type CatalogColumnType = "entero" | "decimal" | "texto" | "geometria" | "fecha";
export interface CatalogColumn { nombre: string; tipo: CatalogColumnType; unidad: string | null }
export interface CatalogEntry {
  id: string; archivo: string; formato: "csv" | "geojson"; nombre: string; descripcion: string; procedencia: string; clave: string;
  filas: number; bytes: number; sha256: string; geometria: boolean; fuentes: string[];
  origenGeometria: string | null; columnas: CatalogColumn[]; notas: string[];
}
export interface CatalogManifest { version: 1; origen: string; entradas: CatalogEntry[] }

/**
 * Classifies a catalog entry for its list tag: «geometria» when it is geometry, «muestra» when its provenance
 * starts with «Datos de muestra», and «concepto» otherwise (a table that describes a concept diagram).
 */
export function catalogEntryKind(entry: Pick<CatalogEntry, "geometria" | "procedencia">): "geometria" | "muestra" | "concepto" {
  if (entry.geometria) return "geometria";
  return entry.procedencia.startsWith("Datos de muestra") ? "muestra" : "concepto";
}

/** Thrown when a catalog file cannot be downloaded (status 0 = network failure). */
export class CatalogDownloadError extends Error {
  constructor(readonly status: number, readonly file: string) { super(`catalog download failed: ${file} (${status})`); this.name = "CatalogDownloadError"; }
}

const ID_PATTERN = /^[a-z][a-z0-9_]*$/;
const COLUMN_TYPES: ReadonlySet<string> = new Set<CatalogColumnType>(["entero", "decimal", "texto", "geometria", "fecha"]);

function invalid(where: string): never {
  throw new Error(`invalid catalog manifest: ${where}`);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function str(obj: Record<string, unknown>, key: string, where: string): string {
  const v = obj[key];
  if (typeof v !== "string") invalid(`${where}.${key}`);
  return v;
}

function count(obj: Record<string, unknown>, key: string, where: string): number {
  const v = obj[key];
  if (typeof v !== "number" || !Number.isInteger(v) || v < 0) invalid(`${where}.${key}`);
  return v;
}

function strList(obj: Record<string, unknown>, key: string, where: string): string[] {
  const v = obj[key];
  if (!Array.isArray(v)) invalid(`${where}.${key}`);
  return v.map((item, i) => (typeof item === "string" ? item : invalid(`${where}.${key}[${i}]`)));
}

function parseColumn(value: unknown, where: string): CatalogColumn {
  if (!isRecord(value)) invalid(where);
  const nombre = str(value, "nombre", where);
  const tipo = str(value, "tipo", where);
  if (!COLUMN_TYPES.has(tipo)) invalid(`${where}.tipo`);
  const unidad = value.unidad;
  if (unidad !== null && typeof unidad !== "string") invalid(`${where}.unidad`);
  return { nombre, tipo: tipo as CatalogColumnType, unidad };
}

function parseEntry(value: unknown, where: string): CatalogEntry {
  if (!isRecord(value)) invalid(where);
  const id = str(value, "id", where);
  if (!ID_PATTERN.test(id)) invalid(`${where}.id`);
  const formato = str(value, "formato", where);
  if (formato !== "csv" && formato !== "geojson") invalid(`${where}.formato`);
  const archivo = str(value, "archivo", where);
  if (archivo !== `${id}.${formato}`) invalid(`${where}.archivo`);
  if (typeof value.geometria !== "boolean") invalid(`${where}.geometria`);
  const origenGeometria = value.origenGeometria;
  if (origenGeometria !== null && typeof origenGeometria !== "string") invalid(`${where}.origenGeometria`);
  if (!Array.isArray(value.columnas)) invalid(`${where}.columnas`);
  return {
    id,
    archivo,
    formato,
    nombre: str(value, "nombre", where),
    descripcion: str(value, "descripcion", where),
    procedencia: str(value, "procedencia", where),
    clave: str(value, "clave", where),
    filas: count(value, "filas", where),
    bytes: count(value, "bytes", where),
    sha256: str(value, "sha256", where),
    geometria: value.geometria,
    fuentes: strList(value, "fuentes", where),
    origenGeometria,
    columnas: value.columnas.map((c, i) => parseColumn(c, `${where}.columnas[${i}]`)),
    notas: strList(value, "notas", where),
  };
}

/** Validates the shape of public/catalogo/manifest.json (CatalogManifest); throws Error("invalid catalog manifest: <path>") on the first problem.
 *  Also requires every id to match /^[a-z][a-z0-9_]*$/, archivo === `${id}.${formato}`, ids unique. */
export function parseCatalogManifest(value: unknown): CatalogManifest {
  if (!isRecord(value)) invalid("manifest");
  if (value.version !== 1) invalid("version");
  const origen = str(value, "origen", "manifest");
  if (!Array.isArray(value.entradas)) invalid("entradas");
  const entradas = value.entradas.map((e, i) => parseEntry(e, `entradas[${i}]`));
  const seen = new Set<string>();
  entradas.forEach((e, i) => {
    if (seen.has(e.id)) invalid(`entradas[${i}].id`);
    seen.add(e.id);
  });
  return { version: 1, origen, entradas };
}

/** GET `${CATALOG_BASE_URL}/manifest.json` with { cache: "no-cache" }; !ok → CatalogDownloadError(status, "manifest.json");
 *  a rejected fetch → CatalogDownloadError(0, "manifest.json"); then parseCatalogManifest(await res.json()). */
export async function fetchCatalogManifest(fetchImpl: typeof fetch = fetch): Promise<CatalogManifest> {
  let res: Response;
  try {
    res = await fetchImpl(`${CATALOG_BASE_URL}/manifest.json`, { cache: "no-cache" });
  } catch {
    throw new CatalogDownloadError(0, "manifest.json");
  }
  if (!res.ok) throw new CatalogDownloadError(res.status, "manifest.json");
  return parseCatalogManifest(await res.json());
}

/** True when the table's column names are exactly the entry's (same count, same set; order ignored; case-sensitive). */
export function matchesCatalogColumns(entry: CatalogEntry, columns: ReadonlyArray<{ name: string }>): boolean {
  if (columns.length !== entry.columnas.length) return false;
  const expected = new Set(entry.columnas.map((c) => c.nombre));
  const actual = new Set(columns.map((c) => c.name));
  if (actual.size !== expected.size) return false;
  for (const name of actual) if (!expected.has(name)) return false;
  return true;
}

/** Suffix rank of a table name for an entry: -1 for `<id>`, n for `<id>_<n>`, null when the name does not belong. */
function suffixRank(id: string, name: string): number | null {
  if (name === id) return -1;
  if (!name.startsWith(`${id}_`)) return null;
  const rest = name.slice(id.length + 1);
  return /^\d+$/.test(rest) ? Number(rest) : null;
}

/** The «already loaded» rule: a table named `<id>` or `<id>_<n>` (n = digits)
 *  whose columns match. Several → the one named exactly `<id>`, else the smallest n. None → null. */
export function findLoadedCatalogTable(entry: CatalogEntry, tables: ReadonlyArray<DataTable>): DataTable | null {
  let best: DataTable | null = null;
  let bestRank = Infinity;
  for (const table of tables) {
    const rank = suffixRank(entry.id, table.name);
    if (rank === null || rank >= bestRank) continue;
    if (!matchesCatalogColumns(entry, table.columns)) continue;
    best = table;
    bestRank = rank;
  }
  return best;
}

/** The entry a table belongs to under the same rule, or null (used to show the plain name next to the real one). */
export function findCatalogEntryForTable(manifest: CatalogManifest, table: DataTable): CatalogEntry | null {
  return (
    manifest.entradas.find(
      (entry) => suffixRank(entry.id, table.name) !== null && matchesCatalogColumns(entry, table.columns),
    ) ?? null
  );
}

/** Entries in manifest order for which findLoadedCatalogTable returns null. */
export function catalogEntriesNotLoaded(manifest: CatalogManifest, tables: ReadonlyArray<DataTable>): CatalogEntry[] {
  return manifest.entradas.filter((entry) => findLoadedCatalogTable(entry, tables) === null);
}

/** The panel's search applied to the catalog: `query.trim().toLowerCase()`; empty → all entries; else the entries whose
 *  `id` or `nombre` (lower-cased) includes it. Same matching as the panel's own table filter (`filteredTables` in DataPanel). */
export function filterCatalogEntries(entries: ReadonlyArray<CatalogEntry>, query: string): CatalogEntry[] {
  const q = query.trim().toLowerCase();
  if (!q) return [...entries];
  return entries.filter((e) => e.id.toLowerCase().includes(q) || e.nombre.toLowerCase().includes(q));
}

export interface CatalogLoadDeps {
  /** Read at call time (never a render-time snapshot): callers pass `() => dataStoreApi.getState().tables`. */
  getTables: () => ReadonlyArray<DataTable>;
  uploadFile: (file: File) => Promise<DataTable>;
  /** The store's refreshTables; called after a failed upload (the server may have created the table anyway) and after
   *  a successful one (to confirm the table's name against this account's own tables). */
  refreshTables?: () => Promise<void>;
  fetchImpl?: typeof fetch;
}
export interface CatalogLoadResult { table: DataTable; reused: boolean }

/** 1) findLoadedCatalogTable(entry, deps.getTables()) → { table, reused: true } without any request.
 *  2) fetchImpl(`${CATALOG_BASE_URL}/${entry.archivo}`); !ok → CatalogDownloadError(status, archivo); rejected → (0, archivo).
 *  3) uploadFile(new File([await res.blob()], entry.archivo, { type: entry.formato === "csv" ? "text/csv" : "application/geo+json" }))
 *     — the SAME store action the sample button uses.
 *  4) Confirm the name (table names are unique across the server, and the upload's response can carry another
 *     account's name when two accounts upload the same file at once): `await deps.refreshTables()`, then
 *     findLoadedCatalogTable(entry, deps.getTables()) → { table: <that>, reused: false }. Without refreshTables, when it
 *     rejects, or when it finds none → { table: <the upload's resolved DataTable>, reused: false }.
 *  When uploadFile rejects: `await deps.refreshTables?.()` (its own error swallowed), then rethrow the upload error
 *  unchanged — so a table the server created before the response was lost is seen as «already loaded» next time. */
export async function loadCatalogEntry(entry: CatalogEntry, deps: CatalogLoadDeps): Promise<CatalogLoadResult> {
  const loaded = findLoadedCatalogTable(entry, deps.getTables());
  if (loaded) return { table: loaded, reused: true };

  // Called through a local binding: `deps.fetchImpl(…)` would call the browser's fetch with `this = deps`.
  const fetchImpl = deps.fetchImpl ?? fetch;
  let res: Response;
  try {
    res = await fetchImpl(`${CATALOG_BASE_URL}/${entry.archivo}`);
  } catch {
    throw new CatalogDownloadError(0, entry.archivo);
  }
  if (!res.ok) throw new CatalogDownloadError(res.status, entry.archivo);
  const file = new File([await res.blob()], entry.archivo, {
    type: entry.formato === "csv" ? "text/csv" : "application/geo+json",
  });

  let uploaded: DataTable;
  try {
    uploaded = await deps.uploadFile(file);
  } catch (uploadError) {
    try {
      await deps.refreshTables?.();
    } catch {
      // The upload error is the one that matters.
    }
    throw uploadError;
  }

  // Table names are unique across the whole server: when two accounts upload the same file at once, the upload's own
  // response can carry the other account's name. Confirm it against this account's tables.
  if (!deps.refreshTables) return { table: uploaded, reused: false };
  try {
    await deps.refreshTables();
  } catch {
    return { table: uploaded, reused: false };
  }
  return { table: findLoadedCatalogTable(entry, deps.getTables()) ?? uploaded, reused: false };
}

const pendingLoads = new Map<string, Promise<CatalogLoadResult>>();

/** loadCatalogEntry, but a second call for the same entry.id while the first is pending returns the SAME promise
 *  (module-level Map<string, Promise<CatalogLoadResult>>, entry removed in finally). Panel and step select both use this. */
export function loadCatalogEntryOnce(entry: CatalogEntry, deps: CatalogLoadDeps): Promise<CatalogLoadResult> {
  const existing = pendingLoads.get(entry.id);
  if (existing) return existing;
  const promise = (async () => {
    try {
      return await loadCatalogEntry(entry, deps);
    } finally {
      pendingLoads.delete(entry.id);
    }
  })();
  pendingLoads.set(entry.id, promise);
  return promise;
}
