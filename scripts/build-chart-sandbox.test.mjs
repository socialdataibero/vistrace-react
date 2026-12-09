import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { buildDocument, findForbidden, scriptHashes, SOURCES } from "./build-chart-sandbox.mjs";

const fake = (texts) => texts.map((text, i) => ({ file: `f${i}.js`, text }));

test("cada fuente queda en su <script>, en orden y byte a byte", () => {
  const html = buildDocument(fake(["var a = 1;\n", "var b = '<b>';", "// x\n"]));
  const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  assert.deepEqual(scripts, ["var a = 1;\n", "var b = '<b>';", "// x\n"]);
  assert.ok(html.startsWith("<!doctype html>"));
  assert.ok(!html.includes("'unsafe-inline' 'unsafe-eval'"));
  assert.ok(html.includes('<main id="grafica"></main>'));
  assert.ok(!html.includes(" src="));
});

const sha = (text) => `'sha256-${createHash("sha256").update(text, "utf8").digest("base64")}'`;

test("script-src del <meta> lleva el hash de cada fuente, en orden, y no 'unsafe-inline'", () => {
  const texts = ["var a = 1;\n", "var ñ = 'á';", "// x\n"];
  assert.deepEqual(scriptHashes(fake(texts)), texts.map(sha));
  const html = buildDocument(fake(texts));
  const content = /http-equiv="Content-Security-Policy"\s+content="([^"]*)"/.exec(html)[1];
  const scriptSrc = content.split(";").map((d) => d.trim()).find((d) => d.startsWith("script-src "));
  assert.equal(scriptSrc, `script-src ${texts.map(sha).join(" ")} 'unsafe-eval'`);
  assert.ok(!content.includes("'unsafe-inline' 'unsafe-eval'"));
  // style-src sigue en línea: las gráficas ponen estilos con atributos.
  assert.ok(content.includes("style-src 'unsafe-inline'"));
});

// La cabecera del documento admite scripts en línea: los reduce a los seis este <meta>, que el navegador solo atiende
// dentro de <head> y que rige desde donde aparece.
test("hay un solo <meta> CSP, en <head> y antes del primer <script>", () => {
  const html = buildDocument(fake(["var a = 1;", "var b = 2;"]));
  assert.equal(html.match(/http-equiv="Content-Security-Policy"/g).length, 1);
  const meta = html.indexOf('http-equiv="Content-Security-Policy"');
  assert.ok(meta > html.indexOf("<head>"));
  assert.ok(meta < html.indexOf("</head>"));
  assert.ok(meta < html.indexOf("<script"));
});

test("es determinista", () => {
  assert.equal(buildDocument(fake(["a", "b"])), buildDocument(fake(["a", "b"])));
});

for (const bad of ["x</script>y", "x</SCRIPT >y", "a<script>b", "a<ScRiPt", "a<!-- b"]) {
  test(`rechaza ${JSON.stringify(bad)}`, () => {
    const found = findForbidden(fake(["ok", bad]));
    assert.equal(found.length > 0, true);
    assert.equal(found[0].file, "f1.js");
    assert.equal(found[0].index, bad.search(/<!--|<\/?script/i));
    assert.throws(() => buildDocument(fake(["ok", bad])), /f1\.js/);
  });
}

test("las seis fuentes van en el orden del documento", () => {
  assert.equal(SOURCES.length, 6);
  assert.equal(SOURCES.at(-1), "runtime.js");
});

test("el mensaje de rechazo nombra la secuencia y su posición", () => {
  assert.throws(() => buildDocument(fake(["ok", "ab<!--c"])), /f1\.js: «<!--» en la posición 2/);
  assert.throws(() => buildDocument(fake(["x</script>"])), /f0\.js: «<\/script» en la posición 1/);
});

test("escribe el documento aunque se lance por una ruta con enlace simbólico", () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), "sandbox-gen-"));
  try {
    const real = path.join(base, "real");
    fs.mkdirSync(path.join(real, "scripts"), { recursive: true });
    fs.mkdirSync(path.join(real, "public/chart-sandbox/vendor"), { recursive: true });
    fs.copyFileSync(new URL("./build-chart-sandbox.mjs", import.meta.url), path.join(real, "scripts/build-chart-sandbox.mjs"));
    for (const file of SOURCES) fs.writeFileSync(path.join(real, "public/chart-sandbox", file), `/* ${file} */\n`);
    fs.symlinkSync(real, path.join(base, "link"));
    execFileSync(process.execPath, [path.join(base, "link/scripts/build-chart-sandbox.mjs")], { stdio: "pipe" });
    assert.ok(fs.readFileSync(path.join(real, "public/chart-sandbox/index.html"), "utf8").includes("/* runtime.js */"));
  } finally {
    fs.rmSync(base, { recursive: true, force: true });
  }
});
