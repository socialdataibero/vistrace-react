import { t } from "@/i18n";
import type { MessageKey } from "@/i18n";
import { apiFetch } from "@/lib/session";
import { getToken } from "@/stores/authStore";

export type AIProviderId = "anthropic" | "openai" | "gemini" | "ollama" | "lmstudio" | "compatible";

export interface AISettingsView {
  canEdit: boolean;
  source: "saved" | "env" | "none";
  active: { provider: string; model: string } | null;
  privateHostsAllowed: boolean;
  saved: null | {
    provider: AIProviderId;
    model: string;
    baseUrl: string | null;
    hasKey: boolean;
    keyHint: string | null;
    keyReadable: boolean;
    maxOutputTokens: number | null;
    reasoningEffort: string | null;
    updatedAt: string | null;
    updatedBy: string | null;
  };
}

export const AI_PROVIDER_IDS: readonly AIProviderId[] = [
  "anthropic",
  "openai",
  "gemini",
  "ollama",
  "lmstudio",
  "compatible",
];

export interface AIProviderOption {
  id: AIProviderId;
  kind: "cloud" | "local" | "other";
  editableAddress: boolean;
  defaultAddress: string;
  keyRequired: boolean;
  keyUrl: string | null;
}

export const AI_PROVIDER_OPTIONS: Record<AIProviderId, AIProviderOption> = {
  anthropic: {
    id: "anthropic",
    kind: "cloud",
    editableAddress: false,
    defaultAddress: "",
    keyRequired: true,
    keyUrl: "https://platform.claude.com/settings/keys",
  },
  openai: {
    id: "openai",
    kind: "cloud",
    editableAddress: false,
    defaultAddress: "",
    keyRequired: true,
    keyUrl: "https://platform.openai.com/api-keys",
  },
  gemini: {
    id: "gemini",
    kind: "cloud",
    editableAddress: false,
    defaultAddress: "",
    keyRequired: true,
    keyUrl: "https://aistudio.google.com/apikey",
  },
  ollama: {
    id: "ollama",
    kind: "local",
    editableAddress: true,
    defaultAddress: "http://localhost:11434/v1",
    keyRequired: false,
    keyUrl: null,
  },
  lmstudio: {
    id: "lmstudio",
    kind: "local",
    editableAddress: true,
    defaultAddress: "http://localhost:1234/v1",
    keyRequired: false,
    keyUrl: null,
  },
  compatible: {
    id: "compatible",
    kind: "other",
    editableAddress: true,
    defaultAddress: "",
    keyRequired: false,
    keyUrl: null,
  },
};

export class AISettingsRequestError extends Error {
  readonly status: number;
  readonly code?: string;
  constructor(status: number, code?: string) {
    super(code ? `AI settings request failed (${status}, ${code})` : `AI settings request failed (${status})`);
    this.name = "AISettingsRequestError";
    this.status = status;
    this.code = code;
  }
}

export type AITestInput = { provider: AIProviderId; apiKey?: string; useSavedKey?: boolean; baseUrl?: string };
export type AITestResult =
  | { ok: true; models: { id: string; label: string }[] }
  | { ok: false; code: string; status?: number; detail?: string };
export type AISaveInput = {
  provider: AIProviderId;
  model: string;
  apiKey?: string;
  useSavedKey?: boolean;
  baseUrl?: string;
  maxOutputTokens?: number;
  reasoningEffort?: string;
};

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const isNullableString = (v: unknown): v is string | null => v === null || typeof v === "string";
const isNullableNumber = (v: unknown): v is number | null => v === null || (typeof v === "number" && Number.isFinite(v));

export function isAISettingsView(value: unknown): value is AISettingsView {
  if (!isObject(value)) return false;
  if (typeof value.canEdit !== "boolean" || typeof value.privateHostsAllowed !== "boolean") return false;
  if (value.source !== "saved" && value.source !== "env" && value.source !== "none") return false;
  if (value.active !== null) {
    if (!isObject(value.active) || typeof value.active.provider !== "string" || typeof value.active.model !== "string") {
      return false;
    }
  }
  const s = value.saved;
  if (s === null) return true;
  if (!isObject(s)) return false;
  return (
    typeof s.provider === "string" &&
    (AI_PROVIDER_IDS as readonly string[]).includes(s.provider) &&
    typeof s.model === "string" &&
    isNullableString(s.baseUrl) &&
    typeof s.hasKey === "boolean" &&
    isNullableString(s.keyHint) &&
    typeof s.keyReadable === "boolean" &&
    isNullableNumber(s.maxOutputTokens) &&
    isNullableString(s.reasoningEffort) &&
    isNullableString(s.updatedAt) &&
    isNullableString(s.updatedBy)
  );
}

function isTestResult(value: unknown): value is AITestResult {
  if (!isObject(value)) return false;
  if (value.ok === true) {
    return (
      Array.isArray(value.models) &&
      value.models.every((m) => isObject(m) && typeof m.id === "string" && typeof m.label === "string")
    );
  }
  if (value.ok === false) {
    return (
      typeof value.code === "string" &&
      (value.status === undefined || typeof value.status === "number") &&
      (value.detail === undefined || typeof value.detail === "string")
    );
  }
  return false;
}

function apiBase(): string {
  return process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3000/api";
}

async function request(path: string, method: string, body?: unknown, signal?: AbortSignal): Promise<unknown> {
  const token = getToken();
  const headers: Record<string, string> = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers["Content-Type"] = "application/json";
  const res = await apiFetch(`${apiBase()}${path}`, {
    method,
    headers,
    cache: "no-store",
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    ...(signal ? { signal } : {}),
  });
  let data: unknown;
  try {
    data = await res.json();
  } catch {
    data = undefined;
  }
  if (!res.ok) {
    const code = isObject(data) && typeof data.code === "string" ? data.code : undefined;
    throw new AISettingsRequestError(res.status, code);
  }
  if (data === undefined) throw new AISettingsRequestError(res.status);
  return data;
}

/** Drops undefined values and empty strings so optional fields are never sent blank. */
function compact(input: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(input)) {
    if (value === undefined || value === "") continue;
    out[key] = value;
  }
  return out;
}

async function viewRequest(path: string, method: string, body?: unknown, signal?: AbortSignal): Promise<AISettingsView> {
  const data = await request(path, method, body, signal);
  if (!isAISettingsView(data)) throw new AISettingsRequestError(200);
  return data;
}

export function fetchAISettings(signal?: AbortSignal): Promise<AISettingsView> {
  return viewRequest("/ai/settings", "GET", undefined, signal);
}

export async function testAIConnection(input: AITestInput, signal?: AbortSignal): Promise<AITestResult> {
  const data = await request("/ai/settings/test", "POST", compact({ ...input }), signal);
  if (!isTestResult(data)) throw new AISettingsRequestError(200);
  return data;
}

export function saveAISettings(input: AISaveInput): Promise<AISettingsView> {
  return viewRequest("/ai/settings", "PUT", compact({ ...input }));
}

export function removeAISettings(): Promise<AISettingsView> {
  return viewRequest("/ai/settings", "DELETE");
}

/** Visible provider name for the row in the panel; unknown ids come back as given. `compatible` reads «Servidor compatible». */
export function assistantProviderName(provider: string): string {
  if (provider === "compatible") return t("ai.panel.providerCompatible");
  if ((AI_PROVIDER_IDS as readonly string[]).includes(provider)) {
    return t(`ai.settings.providers.${provider}.name` as MessageKey);
  }
  return provider;
}

const SETTINGS_ERROR_CODES = new Set([
  "invalid_key", "forbidden", "quota", "rate_limited", "not_found", "unreachable", "timeout", "bad_response",
  "provider_error", "invalid_address", "blocked_address", "key_required", "saved_key_mismatch", "key_unreadable",
  "model_required", "forbidden_account",
]);

/** Message for a code of the test/save endpoints (unknown → ai.settings.errors.unknown). */
export function settingsErrorMessage(code: string | undefined): string {
  if (code && SETTINGS_ERROR_CODES.has(code)) return t(`ai.settings.errors.${code}` as MessageKey);
  return t("ai.settings.errors.unknown");
}

const CHAT_ERROR_CODES = new Set([
  "ai_not_configured", "ai_invalid_key", "ai_no_access", "ai_quota", "ai_rate_limited", "ai_model_not_found",
  "ai_tools_unsupported", "ai_unreachable", "ai_timeout", "ai_truncated", "ai_key_unreadable", "ai_blocked_address",
]);

/** Message for a `code` of POST /ai/chat, or null when the code is unknown or missing. */
export function chatErrorMessage(code: string | undefined, canEdit: boolean | undefined): string | null {
  if (!code || !CHAT_ERROR_CODES.has(code)) return null;
  // Unknown role (settings not loaded or failed): the message alone, without a hint.
  if (canEdit === undefined) return t(`ai.panel.errors.${code}` as MessageKey);
  return t("ai.panel.errorWithHint", {
    message: t(`ai.panel.errors.${code}` as MessageKey),
    hint: t(canEdit ? "ai.panel.errorAdminHint" : "ai.panel.errorUserHint"),
  });
}
