import { t } from "@/i18n";
import { joinSentences } from "@/lib/errorMessages";

/** Display-side mapping of the server's sign-in error codes. Never used for control flow. */
const CREDENTIALS = "Usuario o contraseña incorrectos.";

const MESSAGES: Record<string, string> = {
  WRONG_PASSWORD: CREDENTIALS,
  USER_NOT_FOUND: CREDENTIALS,
  ACCOUNT_SUSPENDED: "Tu cuenta está suspendida. Pide ayuda a quien administra vistrace.",
  USER_HAS_NO_PASSWORD: "Esta cuenta entra desde Ibero Data. Ábrela desde ahí.",
};

const NETWORK = /Failed to fetch|NetworkError|Load failed|ERR_NETWORK/i;
const THROTTLED = "Demasiados intentos. Espera un minuto y vuelve a intentar.";

export function displayAuthError(message: string): string {
  const text = message.trim();
  const code = text.toUpperCase();
  if (MESSAGES[code]) return MESSAGES[code];
  if (/\b(THROTTLER?|TOO_MANY_REQUESTS|RATE_LIMIT\w*)\b/.test(code) || /too many requests/i.test(text)) return THROTTLED;
  if (NETWORK.test(text)) return joinSentences(t("errors.network.title"), t("errors.network.hint"));
  // Nest serializes message arrays as "A,B"; use the first known code.
  const known = text.split(",").map((p) => MESSAGES[p.trim().toUpperCase()]).find(Boolean);
  return known ?? message;
}
