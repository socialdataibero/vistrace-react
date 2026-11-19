import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

/** Extrae PORT de un texto con formato .env. Tolera una marca BOM al inicio del archivo. */
export function parsePort(texto) {
  const limpio = texto.replace(/^﻿/, '');
  const coincidencia = limpio.match(/^PORT=(\d+)/m);
  return coincidencia ? coincidencia[1] : null;
}

/** Lee PORT de .env.local y, si no está, de .env (en la raíz indicada). */
export function readPort(raiz) {
  for (const archivo of ['.env.local', '.env']) {
    const ruta = resolve(raiz, archivo);
    if (!existsSync(ruta)) continue;
    const puerto = parsePort(readFileSync(ruta, 'utf8'));
    if (puerto) return puerto;
  }
  throw new Error('No se encontró PORT en .env.local ni .env — cópialo de .env.example.');
}
