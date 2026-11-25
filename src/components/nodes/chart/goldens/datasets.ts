import type { ColumnInfo } from "@/types/nodes";

/**
 * Golden datasets, in the shape the server sends: numbers as numbers, DATE and TIMESTAMP as `Date.toJSON()` text.
 * Everything is built from a seeded generator, so the rows are identical on every run. At most 120 rows each.
 */
export interface GoldenDataset {
  id: string;
  columns: ColumnInfo[];
  rows: Record<string, unknown>[];
}

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const round = (value: number, digits = 2) => Math.round(value * 10 ** digits) / 10 ** digits;
const pick = <T,>(items: readonly T[], index: number): T => items[index % items.length];
const utc = (year: number, month: number, day: number, hour = 0, minute = 0) => new Date(Date.UTC(year, month, day, hour, minute)).toJSON();

const col = (name: string, type: string): ColumnInfo => ({ name, type, nullable: true });

const PRODUCTOS_5 = ["Café", "Té", "Cacao", "Azúcar", "Harina"];
const REGIONES_3 = ["Norte", "Centro", "Sur"];
const SEGMENTOS_3 = ["Alto", "Medio", "Bajo"];
const GRUPOS_12 = ["Ahorro", "Becas", "Crédito", "Divisas", "Empleo", "Fondos", "Gastos", "Hipotecas", "Ingresos", "Juntas", "Kioscos", "Leasing"];

/** 5 categories, values from 1000 up, rates in [0, 1], average-like and negative columns, 3 regions. */
function ventas5(): GoldenDataset {
  const rnd = mulberry32(11);
  const rows = Array.from({ length: 30 }, (_, i) => ({
    producto: pick(PRODUCTOS_5, i),
    ventas: round(1000 + rnd() * 89000),
    unidades: 1 + Math.floor(rnd() * 40),
    precio_medio: round(4 + rnd() * 56),
    tasa_conversion: round(rnd(), 3),
    margen: round(-0.2 + rnd() * 0.6, 3),
    pequeno: round(rnd() * 0.9, 3),
    balance: round(-500 + rnd() * 1500),
    region: pick(REGIONES_3, Math.floor(i / 5) + i),
  }));
  return {
    id: "ventas5",
    columns: [col("producto", "VARCHAR"), col("ventas", "DOUBLE"), col("unidades", "INTEGER"), col("precio_medio", "DOUBLE"), col("tasa_conversion", "DOUBLE"), col("margen", "DOUBLE"), col("pequeno", "DOUBLE"), col("balance", "DOUBLE"), col("region", "VARCHAR")],
    rows,
  };
}

/** 16 categories; null and "" sprinkled in category, value and colour. */
function cats16(): GoldenDataset {
  const rnd = mulberry32(22);
  const rows = Array.from({ length: 48 }, (_, i) => {
    const categoria: string | null = i === 5 ? null : i === 20 ? "" : `Cat ${String((i % 16) + 1).padStart(2, "0")}`;
    const grupo: string | null = i === 3 ? null : i === 9 || i === 30 ? "" : pick(SEGMENTOS_3, i);
    const valor: number | null = i === 7 || i === 41 ? null : round(rnd() * 900 + 50);
    return { categoria, valor, tasa_exito: round(rnd(), 3), grupo };
  });
  return { id: "cats16", columns: [col("categoria", "VARCHAR"), col("valor", "DOUBLE"), col("tasa_exito", "DOUBLE"), col("grupo", "VARCHAR")], rows };
}

/** 60 categories with labels of 20 characters or more, 12 colour groups and a numeric colour column. */
function cats60(): GoldenDataset {
  const rnd = mulberry32(33);
  const rows = Array.from({ length: 60 }, (_, i) => ({
    departamento: `Departamento de Operaciones ${String(i + 1).padStart(2, "0")}`,
    presupuesto: round(1200 + rnd() * 48000),
    puntaje: round(rnd() * 100),
    grupo12: pick(GRUPOS_12, i),
    tamano: round(1 + rnd() * 9),
  }));
  return { id: "cats60", columns: [col("departamento", "VARCHAR"), col("presupuesto", "DOUBLE"), col("puntaje", "DOUBLE"), col("grupo12", "VARCHAR"), col("tamano", "DOUBLE")], rows };
}

/** Years as INTEGER and as VARCHAR, three series. */
function anios(textual: boolean): GoldenDataset {
  const rnd = mulberry32(textual ? 45 : 44);
  const rows = Array.from({ length: 33 }, (_, i) => {
    const year = 2010 + (i % 11);
    return { anio: textual ? String(year) : year, valor: round(100 + (i % 11) * 30 + rnd() * 80), serie: pick(["A", "B", "C"], Math.floor(i / 11)) };
  });
  return { id: textual ? "aniosTxt" : "aniosInt", columns: [col("anio", textual ? "VARCHAR" : "INTEGER"), col("valor", "DOUBLE"), col("serie", "VARCHAR")], rows };
}

/** DATE over 90 days, three series. */
function fecha90(): GoldenDataset {
  const rnd = mulberry32(55);
  const rows = Array.from({ length: 90 }, (_, i) => ({
    fecha: utc(2024, 0, 1 + i),
    valor: round(50 + Math.sin(i / 9) * 30 + rnd() * 20),
    serie: pick(["Web", "Tienda", "Telefono"], i),
    puntos: round(rnd() * 40),
  }));
  return { id: "fecha90", columns: [col("fecha", "DATE"), col("valor", "DOUBLE"), col("serie", "VARCHAR"), col("puntos", "DOUBLE")], rows };
}

/** DATE over 10 years, monthly. */
function fecha10y(): GoldenDataset {
  const rnd = mulberry32(66);
  const rows = Array.from({ length: 120 }, (_, i) => ({
    fecha: utc(2014 + Math.floor(i / 12), i % 12, 1),
    valor: round(1000 + i * 12 + rnd() * 300),
    serie: pick(["Local", "Exterior"], i),
  }));
  return { id: "fecha10y", columns: [col("fecha", "DATE"), col("valor", "DOUBLE"), col("serie", "VARCHAR")], rows };
}

/** TIMESTAMP within one day. */
function ts1d(): GoldenDataset {
  const rnd = mulberry32(77);
  const rows = Array.from({ length: 96 }, (_, i) => ({
    momento: utc(2024, 4, 14, Math.floor(i / 4), (i % 4) * 15),
    lecturas: round(10 + Math.sin(i / 10) * 6 + rnd() * 4),
    sensor: pick(["S1", "S2", "S3"], i),
  }));
  return { id: "ts1d", columns: [col("momento", "TIMESTAMP"), col("lecturas", "DOUBLE"), col("sensor", "VARCHAR")], rows };
}

/** VARCHAR ISO text with time. */
function isoTxt(): GoldenDataset {
  const rnd = mulberry32(88);
  const rows = Array.from({ length: 48 }, (_, i) => ({
    marca: `2024-03-${String(1 + Math.floor(i / 24)).padStart(2, "0")}T${String(i % 24).padStart(2, "0")}:00:00`,
    carga: round(20 + rnd() * 60),
  }));
  return { id: "isoTxt", columns: [col("marca", "VARCHAR"), col("carga", "DOUBLE")], rows };
}

/** A DATE column used as a category. */
function fechaCat(): GoldenDataset {
  const rnd = mulberry32(99);
  const rows = Array.from({ length: 16 }, (_, i) => ({ fecha: utc(2024, 5, 3 + (i % 8) * 7), ingresos: round(2000 + rnd() * 6000), canal: pick(["Directo", "Socios"], i) }));
  return { id: "fechaCat", columns: [col("fecha", "DATE"), col("ingresos", "DOUBLE"), col("canal", "VARCHAR")], rows };
}

/** Stacked data: x, value, segment. High variance (a few huge totals) or low variance. */
function stacked(highVariance: boolean): GoldenDataset {
  const rnd = mulberry32(highVariance ? 111 : 112);
  const periods = ["T1", "T2", "T3", "T4", "T5", "T6", "T7", "T8"];
  const rows = periods.flatMap((periodo, p) =>
    SEGMENTOS_3.map((segmento, s) => ({
      periodo,
      monto: highVariance ? round((p === 2 || p === 6 ? 90000 : 40 + p * 15) * (1 + rnd() * 0.5) * (s + 1)) : round(500 + rnd() * 120 + s * 40),
      segmento,
    }))
  );
  return { id: highVariance ? "stackHi" : "stackLo", columns: [col("periodo", "VARCHAR"), col("monto", "DOUBLE"), col("segmento", "VARCHAR")], rows };
}

/** Grid cartogram: ratios around 1 (diverging) and plain values. */
function cartogram(kind: "ratio" | "plain" | "invalid", withNames = true): GoldenDataset {
  const rnd = mulberry32(kind === "ratio" ? 121 : kind === "plain" ? 122 : 123);
  const names = ["Alba", "Bruma", "Cobre", "Duna", "Eco", "Faro", "Gema", "Hielo", "Isla", "Jade", "Koala", "Lago", "Mar", "Nube", "Oro", "Pino"];
  const size = kind === "ratio" ? 12 : 16;
  const rows = Array.from({ length: size }, (_, i) => {
    const columna = i % 4;
    const fila = Math.floor(i / 4);
    if (kind === "invalid") return { columna: pick(["a", "b", "c"], i), fila: pick(["x", "y"], i), indice: `n${i}`, nombre: names[i] };
    return {
      columna,
      fila,
      indice: kind === "ratio" ? round(0.55 + rnd() * 1.4, 3) : round(100 + rnd() * 9000),
      ...(withNames ? { nombre: names[i] } : {}),
    };
  });
  const indiceType = kind === "invalid" ? "VARCHAR" : "DOUBLE";
  const axisType = kind === "invalid" ? "VARCHAR" : "INTEGER";
  const base = kind === "ratio" ? "cartRatio" : kind === "plain" ? "cartPlain" : "cartInvalid";
  return { id: withNames ? base : `${base}Sin`, columns: [col("columna", axisType), col("fila", axisType), col("indice", indiceType), ...(withNames ? [col("nombre", "VARCHAR")] : [])], rows };
}

/** A single numeric column, for the strip plot without a category. */
function soloValores(): GoldenDataset {
  const rnd = mulberry32(125);
  return { id: "soloValores", columns: [col("lectura", "DOUBLE")], rows: Array.from({ length: 40 }, () => ({ lectura: round(rnd() * rnd() * 500) })) };
}

/** Link data (two coordinates per row) with labels. */
function enlaces(): GoldenDataset {
  const rnd = mulberry32(131);
  const rows = Array.from({ length: 18 }, (_, i) => {
    const antes = round(60 + rnd() * 18, 1);
    return { antes_x: round(1990 + rnd() * 5, 0), antes_y: antes, despues_x: round(2015 + rnd() * 5, 0), despues_y: round(antes + rnd() * 14 - 2, 1), pais: `País ${String.fromCharCode(65 + i)}`, bloque: pick(["Este", "Oeste", "Centro"], i) };
  });
  return { id: "enlaces", columns: [col("antes_x", "DOUBLE"), col("antes_y", "DOUBLE"), col("despues_x", "DOUBLE"), col("despues_y", "DOUBLE"), col("pais", "VARCHAR"), col("bloque", "VARCHAR")], rows };
}

/** One numeric column with a group, for the beeswarm. */
function enjambre(): GoldenDataset {
  const rnd = mulberry32(141);
  const rows = Array.from({ length: 80 }, (_, i) => ({ salario: round(900 + rnd() * rnd() * 6000), nivel: pick(SEGMENTOS_3, i), antiguedad: round(rnd() * 20, 1) }));
  return { id: "enjambre", columns: [col("salario", "DOUBLE"), col("nivel", "VARCHAR"), col("antiguedad", "DOUBLE")], rows };
}

/** Numeric x and y with a size, three groups and a numeric colour column. */
function dispersion(): GoldenDataset {
  const rnd = mulberry32(151);
  const rows = Array.from({ length: 60 }, (_, i) => {
    const x = round(rnd() * 100);
    return { x_valor: x, y_valor: round(x * 0.6 + rnd() * 40 - 10), tam: round(1 + rnd() * 50), grupo: pick(SEGMENTOS_3, i), intensidad: round(rnd() * 10, 1) };
  });
  return { id: "dispersion", columns: [col("x_valor", "DOUBLE"), col("y_valor", "DOUBLE"), col("tam", "DOUBLE"), col("grupo", "VARCHAR"), col("intensidad", "DOUBLE")], rows };
}

/** Two categories and a value, for the heatmap. */
function calor(): GoldenDataset {
  const rnd = mulberry32(161);
  const days = ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"];
  const slots = ["Mañana", "Mediodía", "Tarde", "Noche", "Madrugada"];
  const rows = days.flatMap((dia) => slots.map((franja) => ({ dia, franja, visitas: round(rnd() * 400 - 20, 0) })));
  return { id: "calor", columns: [col("dia", "VARCHAR"), col("franja", "VARCHAR"), col("visitas", "DOUBLE")], rows };
}

/** Five categories of 20 values with outliers, for the box plot. */
function cajas(): GoldenDataset {
  const rnd = mulberry32(171);
  const rows = Array.from({ length: 100 }, (_, i) => {
    const lote = pick(["L1", "L2", "L3", "L4", "L5"], i);
    const outlier = i % 23 === 0;
    return { lote, peso: round(50 + (i % 5) * 4 + rnd() * 10 + (outlier ? 45 : 0)) };
  });
  return { id: "cajas", columns: [col("lote", "VARCHAR"), col("peso", "DOUBLE")], rows };
}

/** A numeric value, four facet panels and three colour groups. */
function facetas(): GoldenDataset {
  const rnd = mulberry32(181);
  const rows = Array.from({ length: 80 }, (_, i) => ({ edad: round(18 + rnd() * 60, 0), ciudad: pick(["Madrid", "Lima", "Bogotá", "Quito"], i), nivel: pick(SEGMENTOS_3, Math.floor(i / 4)) }));
  return { id: "facetas", columns: [col("edad", "DOUBLE"), col("ciudad", "VARCHAR"), col("nivel", "VARCHAR")], rows };
}

const ALL: GoldenDataset[] = [
  ventas5(), cats16(), cats60(), anios(false), anios(true), fecha90(), fecha10y(), ts1d(), isoTxt(), fechaCat(),
  stacked(true), stacked(false), cartogram("ratio"), cartogram("plain"), cartogram("invalid"), cartogram("ratio", false), cartogram("plain", false), soloValores(),
  enlaces(), enjambre(), dispersion(), calor(), cajas(), facetas(),
];

export const GOLDEN_DATASETS: Record<string, GoldenDataset> = Object.fromEntries(ALL.map((dataset) => [dataset.id, dataset]));

export function getGoldenDataset(id: string): GoldenDataset {
  const dataset = GOLDEN_DATASETS[id];
  if (!dataset) throw new Error(`Unknown golden dataset: ${id}`);
  return dataset;
}
