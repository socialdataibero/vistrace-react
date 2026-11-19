#!/usr/bin/env node
// Revisa que los cambios respeten el mapa de zonas de docs/zonas.json. Sin dependencias.
//
// Uso:
//   node scripts/check-zones.mjs [base]          (por defecto origin/development)
//   node scripts/check-zones.mjs --base=<ref>
//   ZONAS_BASE=<ref> node scripts/check-zones.mjs
//
// Compara el árbol de trabajo (con lo que ya está en commits) contra el punto donde tu rama se separó de la base.
//
// FALLA (código 1) si:
//   - cambió, se eliminó o se renombró una ruta "noTocar";
//   - un bloque de persistencia de CanvasApp.tsx ya no es idéntico al de la base, o no aparece exactamente
//     una vez (sin contar comentarios);
//   - cambió lógica en los componentes de autenticación, o se eliminó uno.
// AVISA (código 0) de los cambios en el resto de rutas "conCuidado" (package.json, lockfile, workflows,
// el mapa de zonas y este script).
//
// El mapa se lee de la base cuando existe ahí, para que editar docs/zonas.json no apague la protección.
// Solo si la base todavía no lo tiene se usa el del árbol de trabajo (y se avisa).

import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), "..");

// Líneas que delatan lógica (no diseño) dentro de los componentes de autenticación.
const PATRON_LOGICA =
  /fetch\(|apiFetch|token|Token|setSession|clearToken|endSession|window\.location|localStorage|sessionStorage|\bawait\b|useEffect|useState|useRef|onSubmit|handleSubmit|handleLogout|handleSave|setError|setLoading|JSON\.|\.ok\b|res\.|response\.|password\s*[=!<>]|username\s*[=!<>]/;
// Módulos cuya importación sí se permite: título del documento, catálogo de textos, primitivas de interfaz y
// el mapeo de códigos de error de solo presentación.
const IMPORTACIONES_PERMITIDAS = ['"@/hooks/useDocumentTitle"', '"@/i18n"', '"@/components/ui/', '"@/lib/authMessages"'];

function esImportacionPermitida(cuerpo) {
  return /^\s*(import\b|\}\s*from\b)/.test(cuerpo) && IMPORTACIONES_PERMITIDAS.some((modulo) => cuerpo.includes(modulo));
}

function ayuda() {
  console.log(`Uso: node scripts/check-zones.mjs [base]
  base   referencia de git contra la que se compara (por defecto origin/development).
         También se puede dar como --base=<ref> o con la variable ZONAS_BASE.

Falla si cambió, se eliminó o se renombró una ruta "noTocar" (incluye src/app/globals.css), si un bloque de
persistencia de CanvasApp.tsx dejó de ser idéntico o si cambió lógica en los componentes de autenticación.
Mapa de zonas: docs/zonas.json (se lee de la base cuando existe ahí).`);
}

function git(...args) {
  return execFileSync("git", ["-c", "core.quotepath=false", "-C", raiz, ...args], {
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
    stdio: ["ignore", "pipe", "pipe"],
  });
}

function gitOpcional(...args) {
  try {
    return git(...args);
  } catch {
    return null;
  }
}

function aRegex(patron) {
  let fuente = "";
  for (let i = 0; i < patron.length; i++) {
    const c = patron[i];
    if (c === "*" && patron[i + 1] === "*") {
      fuente += ".*";
      i++;
      if (patron[i + 1] === "/") i++;
    } else if (c === "*") {
      fuente += "[^/]*";
    } else {
      fuente += c.replace(/[.+?^${}()|[\]\\]/g, "\\$&");
    }
  }
  return new RegExp(`^${fuente}$`);
}

function coincide(ruta, patron) {
  return aRegex(patron).test(ruta);
}

// Quita los comentarios de bloque y las líneas que son solo un comentario, para que pegar el bloque original
// dentro de un comentario no cuente como si siguiera presente.
function sinComentarios(texto) {
  return texto.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^[ \t]*\/\/.*$/gm, "");
}

function contar(texto, fragmento) {
  let total = 0;
  for (let i = texto.indexOf(fragmento); i >= 0; i = texto.indexOf(fragmento, i + fragmento.length)) total++;
  return total;
}

// --- argumentos ---
const args = process.argv.slice(2);
if (args.includes("--ayuda") || args.includes("-h") || args.includes("--help")) {
  ayuda();
  process.exit(0);
}
let base = process.env.ZONAS_BASE || "origin/development";
for (let i = 0; i < args.length; i++) {
  const a = args[i];
  if (a.startsWith("--base=")) base = a.slice(7);
  else if (a === "--base") base = args[++i] ?? base;
  else if (!a.startsWith("-")) base = a;
}

if (gitOpcional("rev-parse", "--verify", "--quiet", `${base}^{commit}`) === null) {
  console.error(`No se encontró la referencia "${base}".`);
  console.error("Trae las ramas con `git fetch origin` o indica otra base: node scripts/check-zones.mjs <rama>.");
  process.exit(2);
}
const puntoComun = (gitOpcional("merge-base", "HEAD", base) ?? base).trim();

// --- mapa de zonas: el de la base si existe; si no, el del árbol de trabajo ---
const avisos = [];
const fallos = [];
let zonas;
const mapaBase = gitOpcional("show", `${puntoComun}:docs/zonas.json`);
try {
  if (mapaBase !== null) {
    zonas = JSON.parse(mapaBase);
  } else {
    zonas = JSON.parse(readFileSync(resolve(raiz, "docs/zonas.json"), "utf8"));
    avisos.push(
      `${base} todavía no tiene docs/zonas.json: se usa el del árbol de trabajo, así que sus cambios no se pueden contrastar con la base.`,
    );
  }
} catch (error) {
  console.error(`No se pudo leer docs/zonas.json (${error instanceof Error ? error.message : error}).`);
  process.exit(2);
}

const modificados = git("diff", "--name-only", "--no-renames", puntoComun).split("\n").filter(Boolean);
const eliminados = new Set(git("diff", "--name-only", "--no-renames", "--diff-filter=D", puntoComun).split("\n").filter(Boolean));
const nuevos = git("ls-files", "--others", "--exclude-standard").split("\n").filter(Boolean);
const cambios = [...new Set([...modificados, ...nuevos])].sort();

// 1. Rutas que no se tocan (incluye las eliminadas o renombradas: un renombrado aparece como eliminado + nuevo).
for (const { ruta, motivo } of zonas.noTocar) {
  for (const archivo of cambios.filter((a) => coincide(a, ruta))) {
    const que = eliminados.has(archivo) ? "eliminada o renombrada" : "modificada";
    fallos.push(`Zona NO TOCAR ${que}: ${archivo}\n     Motivo: ${motivo}`);
  }
}

// 2. Rutas con cuidado.
for (const regla of zonas.conCuidado) {
  const tocados = cambios.filter((archivo) => coincide(archivo, regla.ruta));
  if (tocados.length === 0) continue;

  if (regla.revision === "bloques-identicos") {
    for (const archivo of tocados) {
      const original = gitOpcional("show", `${puntoComun}:${archivo}`);
      if (original === null) continue; // archivo nuevo: no hay bloques que comparar
      let actual = "";
      try {
        actual = readFileSync(resolve(raiz, archivo), "utf8");
      } catch {
        fallos.push(`${archivo} ya no existe (eliminado o renombrado) y contiene bloques de persistencia protegidos.`);
        continue;
      }
      const actualLimpio = sinComentarios(actual);
      for (const bloque of regla.bloquesIntactos) {
        const i = original.indexOf(bloque.inicio);
        const j = i < 0 ? -1 : original.indexOf(bloque.fin, i);
        if (i < 0 || j < 0) {
          fallos.push(
            `La guarda está desactualizada: no encuentro el bloque "${bloque.nombre}" en ${archivo} de la base. Revisa docs/zonas.json.`,
          );
          continue;
        }
        const texto = sinComentarios(original.slice(i, j + bloque.fin.split("\n\n")[0].length));
        const veces = contar(actualLimpio, texto);
        if (veces !== 1) {
          fallos.push(
            veces === 0
              ? `Bloque de persistencia modificado en ${archivo}: ${bloque.nombre}.\n     Debe quedar idéntico a la base (${base}). Solo puedes cambiar el JSX y los callbacks de interfaz.`
              : `Bloque de persistencia duplicado en ${archivo}: ${bloque.nombre}.\n     Debe aparecer exactamente una vez, idéntico a la base (${base}).`,
          );
        }
      }
    }
  } else if (regla.revision === "lineas-de-logica") {
    const esPrueba = (ruta) => /\.test\.tsx?$/.test(ruta);
    for (const archivo of tocados.filter((a) => eliminados.has(a) && !esPrueba(a))) {
      fallos.push(`Archivo eliminado o renombrado en una zona con cuidado: ${archivo}\n     Regla: ${regla.regla}`);
    }
    const diff = git("diff", "-U0", "--no-renames", puntoComun, "--");
    let actual = null;
    let enBloque = false;
    for (const linea of diff.split("\n")) {
      if (linea.startsWith("diff --git ")) {
        actual = null;
        enBloque = false;
        continue;
      }
      if (linea.startsWith("@@")) {
        enBloque = true;
        continue;
      }
      if (!enBloque) {
        if (linea.startsWith("--- a/")) actual = linea.slice(6);
        else if (linea.startsWith("+++ b/")) actual = linea.slice(6);
        continue;
      }
      if (!actual || !coincide(actual, regla.ruta) || esPrueba(actual)) continue;
      if (!/^[+-]/.test(linea)) continue;
      const cuerpo = linea.slice(1);
      if (PATRON_LOGICA.test(cuerpo) && !esImportacionPermitida(cuerpo)) {
        fallos.push(`Cambio que parece lógica en ${actual}: ${linea.trim().slice(0, 140)}\n     Regla: ${regla.regla}`);
      }
    }
    for (const archivo of nuevos.filter((n) => coincide(n, regla.ruta) && !esPrueba(n))) {
      let contenido = "";
      try {
        contenido = readFileSync(resolve(raiz, archivo), "utf8");
      } catch {
        continue;
      }
      const sospechosas = contenido.split("\n").filter((l) => PATRON_LOGICA.test(l) && !esImportacionPermitida(l));
      if (sospechosas.length > 0) {
        fallos.push(
          `Archivo nuevo con lógica en una zona con cuidado: ${archivo} (por ejemplo: ${sospechosas[0].trim().slice(0, 100)})\n     Regla: ${regla.regla}`,
        );
      } else {
        avisos.push(`Archivo nuevo en una zona con cuidado: ${archivo}. Revísalo completo.\n     Regla: ${regla.regla}`);
      }
    }
  } else {
    for (const archivo of tocados) avisos.push(`Cambió ${archivo}.\n     Regla: ${regla.regla}`);
  }
}

// --- resultado ---
const encabezado = `Revisión de zonas contra ${base} (${cambios.length} archivo${cambios.length === 1 ? "" : "s"} con cambios)`;
console.log(encabezado);

if (avisos.length > 0) {
  console.log(`\nAVISOS (${avisos.length}) — revísalos, no bloquean:`);
  for (const a of avisos) console.log(` - ${a}`);
}

if (fallos.length > 0) {
  console.log(`\nERRORES (${fallos.length}):`);
  for (const f of fallos) console.log(` - ${f}`);
  console.log(
    "\nLa revisión FALLÓ. Deshaz esos cambios o pide una decisión al dueño del producto. Consulta docs/GUIA-FRONTEND.md (sección Mapa de zonas).",
  );
  process.exit(1);
}

console.log("\nRevisión de zonas: correcta. No se tocó ninguna zona protegida.");
