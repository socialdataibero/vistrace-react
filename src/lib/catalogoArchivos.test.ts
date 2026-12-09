// @vitest-environment node
import { createHash } from "node:crypto";
import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { catalogEntryKind, parseCatalogManifest, type CatalogEntry, type CatalogManifest } from "./catalogoDatos";

// The shared setup (src/test/setup.ts) clears `document.body` and `localStorage` after every test, which do not
// exist in the node environment. Minimal stand-ins, only when absent, so that its afterEach runs here too.
const g = globalThis as Record<string, unknown>;
if (g.document === undefined) g.document = { body: { innerHTML: "" } };
if (g.localStorage === undefined) g.localStorage = { clear: () => {} };

const DIR = path.join(process.cwd(), "public/catalogo");

const IDS = [
  "estados",
  "paises",
  "indicador",
  "estados_indicadores",
  "serie_anual",
  "migracion",
  "poblacion_migracion",
  "municipios",
  "ocupados",
  "edades",
  "gasto",
  "pisa",
  "transiciones",
  "conjuntos",
  // The nine tables added for the chart forms that had no data (the two concept tables last).
  "internet_indigena",
  "cortes_fuentes",
  "viviendas_servicios",
  "satisfaccion",
  "nacimientos_mes",
  "trayectoria_escolar",
  "nacimientos_diarios",
  "diagrama_pobreza",
  "fuentes_rasgos",
];
const GEOMETRY_IDS = ["estados", "paises"];
const SAMPLE_IDS = IDS.filter((id) => !GEOMETRY_IDS.includes(id));
const CONCEPT_IDS = ["diagrama_pobreza", "fuentes_rasgos"];

/** Quote-aware CSV splitter (RFC 4180: "" inside quotes, commas and line breaks inside quotes). */
function splitCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i++; } else if (c === '"') quoted = false; else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") { row.push(field); field = ""; }
    else if (c === "\n") { row.push(field); rows.push(row); row = []; field = ""; }
    else field += c;
  }
  if (field !== "" || row.length) { row.push(field); rows.push(row); }
  return rows;
}

type Row = Record<string, string | number | null>;

const manifest: CatalogManifest = parseCatalogManifest(JSON.parse(readFileSync(path.join(DIR, "manifest.json"), "utf8")));

/** Every table as objects: CSV values are text (empty → null), GeoJSON values are the JSON properties. */
function readRows(entry: CatalogEntry): Row[] {
  const text = readFileSync(path.join(DIR, entry.archivo), "utf8");
  if (entry.formato === "geojson") {
    const fc = JSON.parse(text) as { features: { properties: Row }[] };
    return fc.features.map((f) => f.properties);
  }
  const [header, ...body] = splitCsv(text);
  return body.map((cells) => Object.fromEntries(header.map((h, i) => [h, cells[i] === "" ? null : cells[i]])));
}

const entry = (id: string) => manifest.entradas.find((e) => e.id === id)!;
const rowsById = new Map(manifest.entradas.map((e) => [e.id, readRows(e)]));

const STATE_KEYS: Record<string, string[]> = {
  estados: ["cve_ent"],
  indicador: ["cve_ent"],
  estados_indicadores: ["cve_ent"],
  serie_anual: ["cve_ent"],
  migracion: ["origen", "destino"],
  poblacion_migracion: ["cve_ent"],
  municipios: ["cve_ent"],
  viviendas_servicios: ["cve_ent"],
};
/** internet_indigena only covers ten states, on purpose (its manifest note names them). */
const INTERNET_INDIGENA_STATES = [4, 7, 12, 13, 20, 21, 23, 24, 30, 31];
/** Tables keyed by region instead of state: «Nacional» or one of the regions of `estados`. */
const REGION_IDS = ["satisfaccion", "nacimientos_mes", "nacimientos_diarios"];
const ALL_32 = Array.from({ length: 32 }, (_, i) => i + 1);

describe("public/catalogo files", () => {
  it("has a valid manifest with the 23 catalog ids in order", () => {
    expect(manifest.version).toBe(1);
    expect(IDS).toHaveLength(23);
    expect(manifest.entradas.map((e) => e.id)).toEqual(IDS);
  });

  describe.each(IDS)("%s", (id) => {
    it("matches its manifest entry (file, bytes, sha256, rows, columns)", () => {
      const e = entry(id);
      const file = path.join(DIR, e.archivo);
      expect(existsSync(file)).toBe(true);
      const buf = readFileSync(file);
      expect(statSync(file).size).toBe(e.bytes);
      expect(buf.length).toBe(e.bytes);
      expect(createHash("sha256").update(buf).digest("hex")).toBe(e.sha256);
      const names = e.columnas.map((c) => c.nombre);
      const text = buf.toString("utf8");
      if (e.formato === "csv") {
        const [header, ...body] = splitCsv(text);
        expect(header).toEqual(names);
        expect(body).toHaveLength(e.filas);
        for (const r of body) expect(r).toHaveLength(names.length);
      } else {
        const fc = JSON.parse(text) as { type: string; features: { properties: object; geometry: unknown }[] };
        expect(fc.type).toBe("FeatureCollection");
        expect(fc.features).toHaveLength(e.filas);
        for (const f of fc.features) expect([...Object.keys(f.properties), "geometry"]).toEqual(names);
      }
    });
  });

  it("follows the key standard", () => {
    for (const [id, rows] of rowsById) {
      const keyCols = entry(id).columnas.map((c) => c.nombre).filter((n) => ["cve_ent", "origen", "destino"].includes(n));
      for (const col of keyCols) {
        for (const r of rows) {
          const raw = r[col];
          const v = typeof raw === "number" ? raw : Number(raw);
          expect(String(raw), `${id}.${col}`).toMatch(/^(0|[1-9]\d*)$/);
          expect(Number.isInteger(v) && v >= 0 && v <= 32, `${id}.${col}=${raw}`).toBe(true);
          if (v === 0) expect(id, `${id}.${col} has 0`).toBe("serie_anual");
        }
      }
    }
    for (const [id, keyCols] of Object.entries(STATE_KEYS)) {
      for (const col of keyCols) {
        const seen = new Set(rowsById.get(id)!.map((r) => Number(r[col])).filter((v) => v !== 0));
        const expected = id === "migracion" && col === "origen" ? ALL_32.filter((v) => ![3, 4, 23, 31].includes(v)) : ALL_32;
        expect([...seen].sort((a, b) => a - b), `${id}.${col}`).toEqual(expected);
      }
    }
    for (const [id, rows] of rowsById) {
      if (!entry(id).columnas.some((c) => c.nombre === "sexo")) continue;
      for (const r of rows) expect(["Mujeres", "Hombres", "Total"], `${id}.sexo`).toContain(r.sexo);
    }
    const nameByCve = new Map(rowsById.get("estados")!.map((r) => [Number(r.cve_ent), r.entidad]));
    expect(nameByCve.size).toBe(32);
    for (const id of ["indicador", "internet_indigena", "viviendas_servicios"]) {
      for (const r of rowsById.get(id)!) expect(r.entidad, id).toBe(nameByCve.get(Number(r.cve_ent)));
    }
    const internet = new Set(rowsById.get("internet_indigena")!.map((r) => Number(r.cve_ent)));
    expect([...internet].sort((a, b) => a - b)).toEqual(INTERNET_INDIGENA_STATES);
  });

  it("names regions as `estados` does and writes «Nacional», never «Todo el país»", () => {
    const regions = new Set(rowsById.get("estados")!.map((r) => r.region));
    expect(regions.size).toBe(4);
    for (const id of REGION_IDS) {
      expect(entry(id).columnas.map((c) => c.nombre), id).toContain("region");
      const seen = new Set(rowsById.get(id)!.map((r) => r.region));
      expect([...seen].sort(), id).toEqual([...regions, "Nacional"].sort());
    }
    for (const id of SAMPLE_IDS) {
      expect(readFileSync(path.join(DIR, entry(id).archivo), "utf8").includes("Todo el país"), id).toBe(false);
    }
  });

  it("classifies the real manifest as 2 geometry, 2 concept and 19 sample entries", () => {
    const ids = (kind: string) => manifest.entradas.filter((e) => catalogEntryKind(e) === kind).map((e) => e.id);
    expect(ids("geometria")).toEqual(["estados", "paises"]);
    expect(ids("concepto")).toEqual(["diagrama_pobreza", "fuentes_rasgos"]);
    expect(ids("muestra")).toHaveLength(19);
  });

  it("keeps nacimientos_diarios.fecha as an ISO date of type «fecha»", () => {
    expect(entry("nacimientos_diarios").columnas[0]).toMatchObject({ nombre: "fecha", tipo: "fecha" });
    const fechas = rowsById.get("nacimientos_diarios")!.map((r) => String(r.fecha));
    expect(fechas.every((f) => /^\d{4}-\d{2}-\d{2}$/.test(f))).toBe(true);
    expect(fechas[0]).toBe("2023-01-01");
    expect(fechas.at(-1)).toBe("2024-12-31");
  });

  it("describes each entry with the agreed texts", () => {
    for (const e of manifest.entradas) {
      if (e.id === "estados" || e.id === "paises") {
        expect(e.procedencia.startsWith("Geometría real de referencia"), e.id).toBe(true);
        expect(e.geometria, e.id).toBe(true);
      } else {
        // The two concept tables are the stated exception: they describe a diagram, not sample data.
        expect(e.procedencia.startsWith("Datos de muestra"), e.id).toBe(!CONCEPT_IDS.includes(e.id));
        expect(e.geometria, e.id).toBe(false);
      }
      expect(e.descripcion.includes(". "), e.id).toBe(false);
    }
    // The panel prints it after «Origen de la geometría:», so the value does not repeat «Origen».
    expect(entry("estados").origenGeometria).toBe("No declarado en la plantilla.");
    expect(manifest.entradas.filter((e) => e.geometria).map((e) => e.id)).toEqual(GEOMETRY_IDS);
    expect(manifest.entradas.filter((e) => e.procedencia.startsWith("Datos de muestra (sintéticos)")).map((e) => e.id)).toEqual(
      SAMPLE_IDS.filter((id) => !CONCEPT_IDS.includes(id)),
    );
    for (const id of CONCEPT_IDS) {
      expect(entry(id).fuentes, id).toEqual(["src/galeria/conceptos.md"]);
      expect(entry(id).procedencia, id).toContain("de concepto tomad");
      expect(entry(id).procedencia, id).toContain("página de la galería src/galeria/conceptos.md");
      expect(entry(id).procedencia.endsWith("no describe a ninguna población."), id).toBe(true);
    }
    // «la pregunta» could be read as a noun: the note says the source asks about the trait.
    const estado = entry("fuentes_rasgos").notas.find((n) => n.startsWith("estado:"))!;
    expect(estado).toContain("la fuente lo pregunta y lo cuenta en el indicador");
    expect(/\bla pregunta\b/.test(estado)).toBe(false);
    expect(entry("pisa").filas).toBe(164);
    expect(entry("pisa").columnas.map((c) => c.nombre)).toEqual([
      "iso3",
      "pais",
      "continente",
      "ocde",
      "latam",
      "anio",
      "puntaje",
      "ee",
    ]);
    expect(rowsById.get("pisa")).toHaveLength(164);
  });
});
