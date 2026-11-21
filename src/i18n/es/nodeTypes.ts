// Área "nodeTypes" del catálogo — nombres y descripciones de los tipos de paso (paquete foundation).
import type { NodeType } from "@/types/nodes";

interface NodeTypeCopy {
  /** Nombre completo (barra de herramientas, menús, ayuda). */
  label: string;
  /** Versión corta para chips y encabezados estrechos. */
  short: string;
  /** Una frase: qué hace el paso. */
  description: string;
}

const types = {
  from: {
    label: "Fuente de datos",
    short: "Fuente",
    description: "Lee una tabla que subiste; es el inicio de todo análisis.",
  },
  sql: {
    label: "Consulta SQL",
    short: "SQL",
    description: "Transforma los datos con una consulta SQL escrita por ti.",
  },
  table: {
    label: "Ver tabla",
    short: "Tabla",
    description: "Muestra el resultado del paso anterior como tabla.",
  },
  group: {
    label: "Agrupar y resumir",
    short: "Agrupar",
    description: "Agrupa filas por una o más columnas y calcula totales, promedios o conteos.",
  },
  join: {
    label: "Unir tablas",
    short: "Unir",
    description: "Combina dos tablas que comparten una columna, por ejemplo un identificador.",
  },
  chart: {
    label: "Crear gráfica",
    short: "Gráfica",
    description: "Convierte el resultado del paso anterior en una gráfica.",
  },
  distinct: {
    label: "Quitar duplicados",
    short: "Sin duplicados",
    description: "Deja solo las filas únicas.",
  },
  controls: {
    label: "Filtro interactivo",
    short: "Filtro",
    description: "Agrega una barra de filtros que se aplica a los pasos siguientes. Mientras ningún filtro tenga un valor, pasan todas las filas.",
  },
  javascript: {
    label: "JavaScript (avanzado)",
    short: "JavaScript",
    description: "Transforma las filas con código JavaScript.",
  },
} as const satisfies Record<NodeType, NodeTypeCopy>;

export const nodeTypes = {
  types,
  /** Kinds of a step type that have their own name in the palette (same NodeType, different config). */
  variants: {
    chartCode: {
      label: "Crear gráfica desde código",
      short: "Gráfica desde código",
      description: "Dibuja una gráfica con tu propio código de Observable Plot o d3.",
    },
  } satisfies Record<string, NodeTypeCopy>,
  groups: {
    data: "Datos",
    prepare: "Preparar",
    explore: "Explorar",
    advanced: "Avanzado",
    assist: "Asistencia",
  },
} as const;
