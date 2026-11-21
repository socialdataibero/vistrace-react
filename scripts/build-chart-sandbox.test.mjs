import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { buildDocument, findForbidden, SOURCES } from "./build-chart-sandbox.mjs";

const fake = (texts) => texts.map((text, i) => ({ file: `f${i}.js`, text }));

test("cada fuente queda en su <script>, en orden y byte a byte", () => {
  const html = buildDocument(fake(["var a = 1;\n", "var b = '<b>';", "// x\n"]));
  const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  assert.deepEqual(scripts, ["var a = 1;\n", "var b = '<b>';", "// x\n"]);
  assert.ok(html.startsWith("<!doctype html>"));
  assert.ok(html.includes("script-src 'unsafe-inline' 'unsafe-eval';"));
  assert.ok(html.includes('<main id="grafica"></main>'));
  assert.ok(!html.includes(" src="));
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
