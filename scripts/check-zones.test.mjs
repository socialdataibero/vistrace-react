// Prueba de scripts/check-zones.mjs con un repositorio de git temporal. Se corre con `npm run test:scripts`.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, before, beforeEach, test } from 'node:test';

const script = new URL('./check-zones.mjs', import.meta.url).pathname;
let repo;

const ZONAS = {
  noTocar: [
    { ruta: 'src/engine/**', motivo: 'motor' },
    { ruta: 'src/app/globals.css', motivo: 'css heredado' },
  ],
  conCuidado: [
    {
      ruta: 'src/components/canvas/CanvasApp.tsx',
      regla: 'bloques',
      revision: 'bloques-identicos',
      bloquesIntactos: [{ nombre: 'persistencia', inicio: '  const persist = useCallback(', fin: '  }, [a]);\n\n  const otra' }],
    },
    { ruta: 'src/components/auth/**', regla: 'solo diseño menor', revision: 'lineas-de-logica' },
    { ruta: 'docs/zonas.json', regla: 'mapa', revision: 'aviso' },
  ],
};
const CANVAS = `export function C() {
  const persist = useCallback(() => {
    save(state);
  }, [a]);

  const otra = 1;
  return null;
}
`;
const LOGIN = `import { t } from "@/i18n";\nexport function L({ error }) {\n  return <p className="text-ink">{error}</p>;\n}\n`;

function git(...args) {
  return execFileSync('git', args, { cwd: repo, encoding: 'utf8' });
}
function escribir(ruta, texto) {
  mkdirSync(dirname(join(repo, ruta)), { recursive: true });
  writeFileSync(join(repo, ruta), texto);
}
function correr() {
  const r = spawnSync('node', ['scripts/check-zones.mjs', 'main'], { cwd: repo, encoding: 'utf8' });
  return { codigo: r.status, salida: r.stdout + r.stderr };
}

before(() => {
  repo = mkdtempSync(join(tmpdir(), 'vt-zonas-'));
  git('init', '-q', '-b', 'main');
  git('config', 'user.email', 'prueba@example.com');
  git('config', 'user.name', 'Prueba');
  git('config', 'commit.gpgsign', 'false');
  mkdirSync(join(repo, 'scripts'));
  copyFileSync(script, join(repo, 'scripts/check-zones.mjs'));
  escribir('docs/zonas.json', JSON.stringify(ZONAS));
  escribir('src/engine/a.ts', 'export const a = 1;\n');
  escribir('src/app/globals.css', 'a{}\n');
  escribir('src/components/canvas/CanvasApp.tsx', CANVAS);
  escribir('src/components/auth/LoginPage.tsx', LOGIN);
  git('add', '-A');
  git('commit', '-q', '-m', 'base');
  git('checkout', '-q', '-b', 'trabajo');
});
beforeEach(() => {
  git('checkout', '-q', '--', '.');
  git('clean', '-fdq');
});
after(() => rmSync(repo, { recursive: true, force: true }));

test('sin cambios pasa', () => {
  assert.equal(correr().codigo, 0);
});

test('editar una ruta protegida falla', () => {
  escribir('src/engine/a.ts', 'export const a = 2;\n');
  const r = correr();
  assert.equal(r.codigo, 1);
  assert.match(r.salida, /src\/engine\/a\.ts/);
});

test('quitar la ruta del mapa en el mismo cambio no apaga la protección', () => {
  escribir('docs/zonas.json', JSON.stringify({ ...ZONAS, noTocar: [] }));
  escribir('src/engine/a.ts', 'export const a = 2;\n');
  const r = correr();
  assert.equal(r.codigo, 1);
  assert.match(r.salida, /Zona NO TOCAR modificada: src\/engine\/a\.ts/);
});

test('editar el mapa se reporta como aviso', () => {
  escribir('docs/zonas.json', JSON.stringify({ ...ZONAS, noTocar: [] }));
  const r = correr();
  assert.equal(r.codigo, 0);
  assert.match(r.salida, /Cambió docs\/zonas\.json/);
});

test('eliminar una ruta protegida falla', () => {
  rmSync(join(repo, 'src/engine/a.ts'));
  const r = correr();
  assert.equal(r.codigo, 1);
  assert.match(r.salida, /eliminada o renombrada: src\/engine\/a\.ts/);
});

test('cambiar fuera de los bloques de CanvasApp pasa; cambiar un bloque falla', () => {
  escribir('src/components/canvas/CanvasApp.tsx', CANVAS.replace('return null;', 'return <div />;'));
  assert.equal(correr().codigo, 0);
  escribir('src/components/canvas/CanvasApp.tsx', CANVAS.replace('save(state);', 'save(other);'));
  assert.equal(correr().codigo, 1);
});

test('pegar el bloque original en un comentario mientras el real cambia falla', () => {
  const bloque = CANVAS.split('\n').slice(1, 4).join('\n');
  const cambiado = CANVAS.replace('save(state);', 'save(other);');
  escribir('src/components/canvas/CanvasApp.tsx', `// ${bloque.replace(/\n/g, '\n// ')}\n${cambiado}`);
  assert.equal(correr().codigo, 1);
  escribir('src/components/canvas/CanvasApp.tsx', `/*\n${bloque}\n*/\n${cambiado}`);
  assert.equal(correr().codigo, 1);
});

test('duplicar el bloque falla', () => {
  escribir('src/components/canvas/CanvasApp.tsx', `${CANVAS}\n${CANVAS.split('\n').slice(1, 6).join('\n')}\n`);
  const r = correr();
  assert.equal(r.codigo, 1);
  assert.match(r.salida, /duplicado/);
});

test('eliminar CanvasApp falla', () => {
  rmSync(join(repo, 'src/components/canvas/CanvasApp.tsx'));
  assert.equal(correr().codigo, 1);
});

test('lógica nueva en un componente de autenticación falla', () => {
  escribir('src/components/auth/LoginPage.tsx', LOGIN.replace('return', 'const x = await fetch("/x");\n  return'));
  const r = correr();
  assert.equal(r.codigo, 1);
  assert.match(r.salida, /parece lógica/);
});

test('mostrar el error con displayAuthError (y su importación) pasa', () => {
  const cambiado = LOGIN.replace('{error}', '{displayAuthError(error)}').replace(
    'import { t }',
    'import { displayAuthError } from "@/lib/authMessages";\nimport { t }',
  );
  escribir('src/components/auth/LoginPage.tsx', cambiado);
  const r = correr();
  assert.equal(r.codigo, 0, r.salida);
});

test('una línea que mezcla una importación permitida con lógica falla', () => {
  escribir('src/components/auth/LoginPage.tsx', `${LOGIN}const z = useDocumentTitle(); await fetch("/x");\n`);
  assert.equal(correr().codigo, 1);
});

test('eliminar un componente de autenticación falla', () => {
  rmSync(join(repo, 'src/components/auth/LoginPage.tsx'));
  assert.equal(correr().codigo, 1);
});

test('un archivo nuevo de autenticación con lógica falla; sin lógica avisa', () => {
  escribir('src/components/auth/Nuevo.tsx', 'export const N = () => { fetch("/x"); return null; };\n');
  assert.equal(correr().codigo, 1);
  escribir('src/components/auth/Nuevo.tsx', 'export const N = () => null;\n');
  const r = correr();
  assert.equal(r.codigo, 0);
  assert.match(r.salida, /Archivo nuevo en una zona con cuidado/);
});

test('el script de producción sigue leyendo el mapa del repositorio real', () => {
  assert.ok(JSON.parse(readFileSync(new URL('../docs/zonas.json', import.meta.url), 'utf8')).noTocar.length > 0);
});
