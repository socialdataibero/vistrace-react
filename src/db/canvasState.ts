import { getToken, useAuthStore } from "@/stores/authStore";
import { apiFetch } from "@/lib/session";
import { PersistedAppState, parsePersistedAppState } from "@/lib/persistence";
import { CanvasPersistenceSession } from "./canvasPersistenceSession";

const API_BASE = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3000/api";

let session = new CanvasPersistenceSession(getToken());
useAuthStore.subscribe((state, previous) => {
  if (state.token === previous.token) return;
  session.invalidate();
  session = new CanvasPersistenceSession(state.token);
});

function authHeaders(requestSession: CanvasPersistenceSession, extra: Record<string, string> = {}): Record<string, string> {
  const token = requestSession.token;
  return token ? { Authorization: `Bearer ${token}`, ...extra } : { ...extra };
}

function canvasUrl(workspace?: string): string {
  return `${API_BASE}/canvases/mine${workspace ? `?${new URLSearchParams({ workspace })}` : ""}`;
}

export async function fetchRemoteCanvasState(workspace?: string): Promise<PersistedAppState | null> {
  const requestSession = session;
  let res: Response;
  try {
    res = await apiFetch(canvasUrl(workspace), { headers: authHeaders(requestSession), cache: "no-store" });
  } catch {
    throw new Error("No se pudo cargar el canvas. Comprueba tu conexión e intenta de nuevo.");
  }
  requestSession.assertActive();
  if (res.status === 404) {
    requestSession.setVersion(workspace);
    return null;
  }
  if (!res.ok) throw new Error(`No se pudo cargar el canvas (${res.status}). Intenta de nuevo.`);
  let data: { state?: unknown; updatedAt?: string } | null;
  try {
    data = await res.json() as { state?: unknown; updatedAt?: string } | null;
  } catch {
    throw new Error("No se pudo leer el canvas guardado. Intenta cargarlo de nuevo.");
  }
  requestSession.assertActive();
  if (data === null || data.state === null) {
    requestSession.setVersion(workspace);
    return null;
  }
  const state = data.state ? parsePersistedAppState(JSON.stringify(data.state)) : null;
  if (!state) throw new Error("El canvas guardado no es válido. No se sobrescribió; intenta cargarlo de nuevo.");
  requestSession.setVersion(workspace, data.updatedAt);
  return state;
}

export class CanvasConflictError extends Error {
  constructor() {
    super("Tus cambios siguen en esta pestaña y el autoguardado se detuvo. Antes de recargar, guarda el borrador con «Exportar .vistrace» en el menú del lienzo (☰, junto al título).");
  }
}

// Saves run one after another: an older save can never land after a newer one.
let saveQueue: Promise<unknown> = Promise.resolve();

export function saveRemoteCanvasState(state: PersistedAppState, workspace?: string, options: { keepalive?: boolean } = {}): Promise<void> {
  const requestSession = session;
  const run = saveQueue.catch(() => undefined).then(() => putCanvasState(requestSession, state, workspace, options));
  saveQueue = run;
  return run;
}

async function putCanvasState(requestSession: CanvasPersistenceSession, state: PersistedAppState, workspace: string | undefined, options: { keepalive?: boolean }): Promise<void> {
  requestSession.assertActive();
  const baseSavedAt = requestSession.version(workspace);
  const res = await apiFetch(canvasUrl(workspace), {
    method: "PUT",
    headers: authHeaders(requestSession, { "Content-Type": "application/json" }),
    body: JSON.stringify(baseSavedAt ? { state, baseSavedAt } : { state }),
    keepalive: options.keepalive,
  });
  if (res.status === 409) throw new CanvasConflictError();
  if (!res.ok) throw new Error(`Error ${res.status} al guardar el canvas`);
  const body = await res.json().catch(() => null) as { savedAt?: string } | null;
  requestSession.assertActive();
  if (body?.savedAt) requestSession.setVersion(workspace, body.savedAt);
}
