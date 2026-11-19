import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { parsePort, readPort } from './read-port.mjs';

test('parsePort lee PORT con y sin BOM', () => {
  assert.equal(parsePort('PORT=4200\nOTRA=1\n'), '4200');
  assert.equal(parsePort('﻿PORT=4200\nOTRA=1\n'), '4200');
  assert.equal(parsePort('OTRA=1\n'), null);
});

test('el .env.example del repositorio no empieza con BOM y sirve para npm run dev', () => {
  const ejemplo = readFileSync(new URL('../.env.example', import.meta.url));
  assert.notDeepEqual([...ejemplo.subarray(0, 3)], [0xef, 0xbb, 0xbf]);
  const carpeta = mkdtempSync(join(tmpdir(), 'vt-port-'));
  writeFileSync(join(carpeta, '.env.local'), ejemplo);
  assert.equal(readPort(carpeta), '4200');
});

test('readPort usa .env si .env.local no existe y falla con un mensaje claro si no hay PORT', () => {
  const carpeta = mkdtempSync(join(tmpdir(), 'vt-port-'));
  assert.throws(() => readPort(carpeta), /No se encontró PORT/);
  writeFileSync(join(carpeta, '.env'), 'PORT=4300\n');
  assert.equal(readPort(carpeta), '4300');
});
