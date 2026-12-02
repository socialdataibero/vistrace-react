import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { after, before, test } from "node:test";
import { chromium } from "playwright";
import ts from "typescript";

const origin = "http://vistrace.test";
let browser;
let page;
let apiRequests = 0;

before(async () => {
  browser = await chromium.launch({
    args: process.env.VISTRACE_SINGLE_PROCESS_CHROMIUM === "1" ? ["--single-process"] : [],
  });
  page = await browser.newPage();
  await page.route(`${origin}/**`, async (route) => {
    const { pathname } = new URL(route.request().url());
    if (pathname === "/") {
      await route.fulfill({ contentType: "text/html", body: "<!doctype html><title>VisTrace sandbox test</title>" });
      return;
    }
    if (pathname === "/api/test") {
      apiRequests++;
      await route.fulfill({ body: "ok", headers: { "Access-Control-Allow-Origin": "*" } });
      return;
    }
    assert.ok(["/javascriptSandbox", "/nodeRowLimits"].includes(pathname));
    const source = await readFile(new URL(`../src/lib${pathname}.ts`, import.meta.url), "utf8");
    const { outputText } = ts.transpileModule(source, {
      compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
    });
    await route.fulfill({ contentType: "text/javascript", body: outputText });
  });
  await page.goto(origin);
});

after(async () => {
  await browser?.close();
});

function run(code, input = []) {
  return page.evaluate(async ({ code, input }) => {
    const { runJavaScriptInSandbox } = await import("/javascriptSandbox");
    return runJavaScriptInSandbox(code, input);
  }, { code, input });
}

test("runs synchronous transforms over more than 250 rows", async () => {
  const input = Array.from({ length: 2_000 }, (_, value) => ({ value }));
  const output = await run(`
    postMessage({ type: "result", json: "[]" });
    return input.map(({ value }) => ({ doubled: value * 2 }));
  `, input);
  assert.equal(output.length, 2_000);
  assert.deepEqual(output.at(-1), { doubled: 3_998 });
});

test("cannot read the host page's token or cookies and cannot send requests", async () => {
  const hostStorage = await page.evaluate(() => {
    localStorage.setItem("vistrace-auth", "test-token");
    document.cookie = "sandbox-test=secret; path=/";
    return [localStorage.getItem("vistrace-auth"), document.cookie];
  });
  assert.deepEqual(hostStorage, ["test-token", "sandbox-test=secret"]);
  await assert.rejects(run('return [{ token: localStorage.getItem("vistrace-auth") }];'), /localStorage is not defined/);
  await assert.rejects(run("return [{ cookie: document.cookie }];"), /document is not defined/);
  assert.deepEqual(await run("return [{ origin: self.origin, windowType: typeof window }];"), [
    { origin: "null", windowType: "undefined" },
  ]);

  // A request to the parent origin must be blocked, even if the endpoint allows CORS.
  const network = await run(`
    const request = new XMLHttpRequest();
    request.open("GET", "${origin}/api/test", false);
    try { request.send(); } catch { return [{ blocked: true }]; }
    return [{ blocked: false }];
  `);
  assert.deepEqual(network, [{ blocked: true }]);
  assert.equal(apiRequests, 0);
});

test("rejects invalid results and terminates a worker that exceeds its deadline", async () => {
  await assert.rejects(run("return [42];"), /JavaScript row 1 is not an object/);
  await assert.rejects(run("return Array(50001).fill({ value: 1 });"), /50000 rows/);
  await assert.rejects(run("for (;;) {}"), /JavaScript execution timed out/);
  assert.equal(await page.locator('iframe[title="JavaScript sandbox"]').count(), 0);
  assert.deepEqual(await run("return [{ value: 1 }];"), [{ value: 1 }]);
});
