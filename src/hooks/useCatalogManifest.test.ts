import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { CatalogManifest } from "@/lib/catalogoDatos";
import { resetCatalogManifestCache, useCatalogManifest } from "./useCatalogManifest";

const MANIFEST: CatalogManifest = {
  version: 1,
  origen: "Plantilla-Frameworks-main/src/data/muestra",
  entradas: [
    {
      id: "indicador",
      archivo: "indicador.csv",
      formato: "csv",
      nombre: "Indicador por estado, año y sexo",
      descripcion: "Porcentaje con numerador, denominador, error estándar y casos; 2000 a 2020 cada cinco años.",
      procedencia: "Datos de muestra (sintéticos); archivo de la plantilla: indicador.csv.",
      clave: "cve_ent, anio, sexo",
      filas: 465,
      bytes: 31635,
      sha256: "b".repeat(64),
      geometria: false,
      fuentes: ["src/data/muestra/indicador.csv"],
      origenGeometria: null,
      columnas: [{ nombre: "cve_ent", tipo: "entero", unidad: null }],
      notas: [],
    },
  ],
};

const ok = () => new Response(JSON.stringify(MANIFEST), { status: 200 });
const fail = () => new Response("nope", { status: 500 });

function deferred<T>() {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

beforeEach(() => {
  resetCatalogManifestCache();
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => vi.unstubAllGlobals());

describe("useCatalogManifest", () => {
  it("serves two components mounted together with one fetch", async () => {
    const fetchMock = vi.fn(async () => ok());
    vi.stubGlobal("fetch", fetchMock);
    const a = renderHook(() => useCatalogManifest());
    const b = renderHook(() => useCatalogManifest());
    expect(a.result.current.status).toBe("loading");
    await waitFor(() => expect(a.result.current.status).toBe("ready"));
    await waitFor(() => expect(b.result.current.status).toBe("ready"));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith("/catalogo/manifest.json", { cache: "no-cache" });
    const s = a.result.current;
    expect(s.status === "ready" && s.manifest.entradas[0].id).toBe("indicador");
  });

  it("ends in error on a 500, warning once", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => fail()));
    const { result } = renderHook(() => useCatalogManifest());
    await waitFor(() => expect(result.current.status).toBe("error"));
    expect(console.warn).toHaveBeenCalledTimes(1);
    expect(String(vi.mocked(console.warn).mock.calls[0][0])).toMatch(/^\[catalogo\] /);
  });

  it("retry() from one component fetches again and both components become ready", async () => {
    const fetchMock = vi.fn(async () => fail());
    vi.stubGlobal("fetch", fetchMock);
    const a = renderHook(() => useCatalogManifest());
    const b = renderHook(() => useCatalogManifest());
    await waitFor(() => expect(a.result.current.status).toBe("error"));
    expect(b.result.current.status).toBe("error");
    expect(fetchMock).toHaveBeenCalledTimes(1);

    fetchMock.mockImplementation(async () => ok());
    act(() => a.result.current.retry());
    expect(b.result.current.status).toBe("loading");
    await waitFor(() => expect(a.result.current.status).toBe("ready"));
    await waitFor(() => expect(b.result.current.status).toBe("ready"));
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("a component mounted after an error starts from error and does not fetch until retry()", async () => {
    const fetchMock = vi.fn(async () => fail());
    vi.stubGlobal("fetch", fetchMock);
    const a = renderHook(() => useCatalogManifest());
    await waitFor(() => expect(a.result.current.status).toBe("error"));
    a.unmount();

    const b = renderHook(() => useCatalogManifest());
    expect(b.result.current.status).toBe("error");
    await act(async () => {});
    expect(fetchMock).toHaveBeenCalledTimes(1);

    fetchMock.mockImplementation(async () => ok());
    act(() => b.result.current.retry());
    await waitFor(() => expect(b.result.current.status).toBe("ready"));
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("a late answer of a request superseded by retry() does not overwrite the newer result", async () => {
    const first = deferred<Response>();
    const second = deferred<Response>();
    const fetchMock = vi.fn().mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
    vi.stubGlobal("fetch", fetchMock);
    const { result } = renderHook(() => useCatalogManifest());
    expect(result.current.status).toBe("loading");
    act(() => result.current.retry());
    expect(fetchMock).toHaveBeenCalledTimes(2);

    await act(async () => {
      second.resolve(fail());
      await second.promise;
    });
    await waitFor(() => expect(result.current.status).toBe("error"));

    await act(async () => {
      first.resolve(ok());
      await first.promise;
    });
    await new Promise((r) => setTimeout(r, 0));
    expect(result.current.status).toBe("error");
  });

  it("an unmount before the response causes no React warning", async () => {
    const gate = deferred<Response>();
    vi.stubGlobal("fetch", vi.fn(() => gate.promise));
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    const { result, unmount } = renderHook(() => useCatalogManifest());
    expect(result.current.status).toBe("loading");
    unmount();
    await act(async () => {
      gate.resolve(ok());
      await gate.promise;
    });
    await new Promise((r) => setTimeout(r, 0));
    expect(errors).not.toHaveBeenCalled();
    expect(vi.mocked(console.warn)).not.toHaveBeenCalled();
  });
});
