import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fetchRemoteCanvasState, saveRemoteCanvasState } from "./canvasState";
import { iberoWorkspace } from "@/stores/iberoStore";
import { canvasFixture, iberoContext, sessionToken } from "@/test/iberoFixtures";
import { useAuthStore } from "@/stores/authStore";

beforeEach(() => useAuthStore.getState().clearToken());
afterEach(() => vi.unstubAllGlobals());

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => { resolve = done; });
  return { promise, resolve };
}

function login(username: string) {
  useAuthStore.getState().setSession(sessionToken(username), { username }, "local");
}

describe("remote canvas isolation", () => {
  it("loads and saves the same dataset workspace and leaves standalone requests on the default", async () => {
    const fetchMock = vi.fn().mockImplementation(async () => new Response(JSON.stringify({ state: canvasFixture() })));
    vi.stubGlobal("fetch", fetchMock);
    const workspace = iberoWorkspace(iberoContext());
    await fetchRemoteCanvasState(workspace);
    await saveRemoteCanvasState(canvasFixture(), workspace);
    await fetchRemoteCanvasState();
    expect(new URL(fetchMock.mock.calls[0][0]).searchParams.get("workspace")).toBe("ibero:organization:dataset-a");
    expect(fetchMock.mock.calls[1][0]).toBe(fetchMock.mock.calls[0][0]);
    expect(new URL(fetchMock.mock.calls[2][0]).search).toBe("");
    expect(iberoWorkspace(iberoContext("dataset-b"))).not.toBe(workspace);
  });

  it.each([
    [404, ""],
    [200, "null"],
    [200, JSON.stringify({ state: null })],
  ])("starts blank only for a missing canvas (%s %s)", async (status, body) => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(body, { status })));
    await expect(fetchRemoteCanvasState()).resolves.toBeNull();
  });

  it.each([403, 500, 503])("rejects a failed load instead of returning a blank canvas (%s)", async (status) => {
    const fetchMock = vi.fn().mockResolvedValue(new Response("{}", { status }));
    vi.stubGlobal("fetch", fetchMock);
    await expect(fetchRemoteCanvasState()).rejects.toThrow("No se pudo cargar");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("rejects network failures and malformed saved state", async () => {
    const fetchMock = vi.fn().mockRejectedValueOnce(new Error("Network unavailable")).mockResolvedValueOnce(new Response("{}"));
    vi.stubGlobal("fetch", fetchMock);
    await expect(fetchRemoteCanvasState()).rejects.toThrow("No se pudo cargar");
    await expect(fetchRemoteCanvasState()).rejects.toThrow("no es válido");
  });
});

describe("remote canvas session races", () => {
  it.each(["replacement", "logout and same token"])("cancels a queued save after %s", async (change) => {
    login("first");
    const response = deferred<Response>();
    const fetchMock = vi.fn().mockReturnValueOnce(response.promise)
      .mockResolvedValue(new Response(JSON.stringify({ savedAt: "2026-12-02T12:00:00.000Z" })));
    vi.stubGlobal("fetch", fetchMock);
    const first = saveRemoteCanvasState(canvasFixture()).catch((error) => error);
    const queued = saveRemoteCanvasState(canvasFixture()).catch((error) => error);
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    if (change === "replacement") login("second");
    else {
      const { token, user } = useAuthStore.getState();
      useAuthStore.getState().clearToken();
      useAuthStore.getState().setSession(token!, user, "local");
    }
    response.resolve(new Response("{}"));
    expect(await first).toBeInstanceOf(Error);
    expect(await queued).toBeInstanceOf(Error);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("does not reuse another session's base version for the same workspace", async () => {
    login("first");
    const fetchMock = vi.fn().mockResolvedValueOnce(new Response(JSON.stringify({
      state: canvasFixture(), updatedAt: "2026-12-02T12:00:00.000Z",
    }))).mockResolvedValue(new Response("{}"));
    vi.stubGlobal("fetch", fetchMock);
    await fetchRemoteCanvasState("shared-workspace");
    login("second");
    await saveRemoteCanvasState(canvasFixture(), "shared-workspace");
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).not.toHaveProperty("baseSavedAt");
  });

  it("rejects an old session's load even if the session changes while reading the body", async () => {
    login("first");
    const body = deferred<{ state: unknown; updatedAt: string }>();
    const json = vi.fn().mockReturnValue(body.promise);
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, status: 200, json }));
    const load = fetchRemoteCanvasState().catch((error) => error);
    await vi.waitFor(() => expect(json).toHaveBeenCalledOnce());
    login("second");
    body.resolve({ state: canvasFixture(), updatedAt: "2026-12-02T12:00:00.000Z" });
    expect(await load).toBeInstanceOf(Error);
  });
});
