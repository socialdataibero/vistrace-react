import { ai } from "./ai";
import { auth } from "./auth";
import { canvas } from "./canvas";
import { charts } from "./charts";
import { common } from "./common";
import { errors } from "./errors";
import { help } from "./help";
import { nodeTypes } from "./nodeTypes";
import { nodes } from "./nodes";
import { publish } from "./publish";
import { shell } from "./shell";
import { sidebar } from "./sidebar";
import { toolbar } from "./toolbar";
import { ui } from "./ui";

/** Catálogo es-MX completo. Cada área vive en su propio archivo (ver src/i18n/README.md). */
export const es = {
  common,
  nodeTypes,
  errors,
  ui,
  shell,
  sidebar,
  toolbar,
  canvas,
  nodes,
  charts,
  help,
  publish,
  ai,
  auth,
} as const;

export type Messages = typeof es;
