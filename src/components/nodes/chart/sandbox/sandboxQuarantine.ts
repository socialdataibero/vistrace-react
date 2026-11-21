// Cuarentena del sandbox de gráficas, compartida por toda la página.
//
// En Chrome todos los iframes aislados de la página viven en un solo proceso. Si el código de una gráfica nunca
// termina, ese proceso deja de contestar a todas, y el navegador solo lo termina unos 9–10 s después de que se
// quita el último iframe aislado de la página. Mientras dura la cuarentena ninguna superficie monta su iframe;
// al terminar, vuelven solas. El plazo se guarda también en sessionStorage: el proceso atascado es de la pestaña
// y sobrevive a una recarga.

export const SANDBOX_QUARANTINE_MS = 11_000;
/** Clave de pestaña (sessionStorage) con el fin de la cuarentena, en milisegundos desde la época. */
export const SANDBOX_QUARANTINE_KEY = "vt-ui:chart-sandbox-quarantine";

let deadline: number | null = null;
let loaded = false;
let timer: ReturnType<typeof setTimeout> | null = null;
const listeners = new Set<() => void>();

function storage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.sessionStorage;
  } catch {
    return null;
  }
}

function writeStored(value: number) {
  try {
    storage()?.setItem(SANDBOX_QUARANTINE_KEY, String(value));
  } catch {
    // Sin almacenamiento la cuarentena vale solo para esta carga de la página.
  }
}

function removeStored() {
  try {
    storage()?.removeItem(SANDBOX_QUARANTINE_KEY);
  } catch {
    // Nada que hacer.
  }
}

function notify() {
  for (const listener of [...listeners]) listener();
}

function end() {
  timer = null;
  deadline = null;
  removeStored();
  notify();
}

function schedule() {
  if (timer !== null) clearTimeout(timer);
  timer = deadline === null ? null : setTimeout(end, Math.max(0, deadline - Date.now()));
}

/** La primera vez lee el plazo guardado; lo descarta si no es un número, ya pasó o está demasiado lejos. */
function load() {
  if (loaded) return;
  loaded = true;
  let raw: string | null = null;
  try {
    raw = storage()?.getItem(SANDBOX_QUARANTINE_KEY) ?? null;
  } catch {
    return;
  }
  if (raw === null) return;
  const stored = raw.trim() === "" ? Number.NaN : Number(raw);
  const now = Date.now();
  // Un reloj equivocado no debe bloquear las gráficas: nada más lejos que una cuarentena completa.
  if (!Number.isFinite(stored) || stored <= now || stored - now > SANDBOX_QUARANTINE_MS) {
    removeStored();
    return;
  }
  deadline = stored;
  schedule();
}

/** Empieza (o alarga) la cuarentena: hasta ahora + SANDBOX_QUARANTINE_MS. Avisa ahora y al terminar. */
export function quarantineSandbox(): void {
  load();
  deadline = Date.now() + SANDBOX_QUARANTINE_MS;
  writeStored(deadline);
  schedule();
  notify();
}

/** Verdadero mientras ningún iframe aislado puede montarse. Estable entre avisos (para useSyncExternalStore). */
export function isSandboxQuarantined(): boolean {
  load();
  return deadline !== null;
}

/** Para useSyncExternalStore: devuelve la función que cancela la suscripción. */
export function subscribeSandboxQuarantine(listener: () => void): () => void {
  load();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Solo para pruebas: olvida todo (también el plazo guardado). */
export function resetSandboxQuarantine(): void {
  if (timer !== null) clearTimeout(timer);
  timer = null;
  deadline = null;
  loaded = false;
  listeners.clear();
  removeStored();
}
