// @vitest-environment node
import { createHash } from "node:crypto";
import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { parseCatalogManifest, type CatalogEntry, type CatalogManifest } from "./catalogoDatos";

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
];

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
};
const ALL_32 = Array.from({ length: 32 }, (_, i) => i + 1);

describe("public/catalogo files", () => {
  it("has a valid manifest with the 14 catalog ids in order", () => {
    expect(manifest.version).toBe(1);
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
    for (const r of rowsById.get("indicador")!) expect(r.entidad).toBe(nameByCve.get(Number(r.cve_ent)));
  });

  it("describes each entry with the agreed texts", () => {
    for (const e of manifest.entradas) {
      if (e.id === "estados" || e.id === "paises") {
        expect(e.procedencia.startsWith("Geometría real de referencia"), e.id).toBe(true);
        expect(e.geometria, e.id).toBe(true);
      } else {
        expect(e.procedencia.startsWith("Datos de muestra (sintéticos)"), e.id).toBe(true);
        expect(e.geometria, e.id).toBe(false);
      }
      expect(e.descripcion.includes(". "), e.id).toBe(false);
    }
    expect(entry("estados").origenGeometria).toBe("Origen no declarado en la plantilla.");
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
