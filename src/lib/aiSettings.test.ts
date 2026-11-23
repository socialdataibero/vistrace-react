import { beforeEach, describe, expect, it, vi } from "vitest";
import { t } from "@/i18n";
import { apiFetch } from "@/lib/session";
import {
  AI_PROVIDER_IDS,
  AI_PROVIDER_OPTIONS,
  AISettingsRequestError,
  assistantProviderName,
  chatErrorMessage,
  fetchAISettings,
  removeAISettings,
  saveAISettings,
  settingsErrorMessage,
  testAIConnection,
  type AISettingsView,
} from "./aiSettings";

vi.mock("@/lib/session", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/session")>()),
  apiFetch: vi.fn(),
}));
vi.mock("@/stores/authStore", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/stores/authStore")>()),
  getToken: () => "tok-123",
}));

const view: AISettingsView = {
  canEdit: true,
  source: "saved",
  active: { provider: "anthropic", model: "claude-x" },
  privateHostsAllowed: true,
  saved: {
    provider: "anthropic", model: "claude-x", baseUrl: null, hasKey: true, keyHint: "abcd", keyReadable: true,
    maxOutputTokens: null, reasoningEffort: null, updatedAt: null, updatedBy: null,
  },
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const BASE = "http://localhost:3000/api";

function lastCall() {
  const [url, init] = vi.mocked(apiFetch).mock.calls.at(-1)!;
  return { url: String(url), init: init as RequestInit, headers: init?.headers as Record<string, string> };
}

beforeEach(() => {
  vi.mocked(apiFetch).mockReset();
});

describe("providers", () => {
  it("lists the six providers in order with their options", () => {
    expect(AI_PROVIDER_IDS).toEqual(["anthropic", "openai", "gemini", "ollama", "lmstudio", "compatible"]);
    for (const id of AI_PROVIDER_IDS) expect(AI_PROVIDER_OPTIONS[id].id).toBe(id);
    expect(AI_PROVIDER_OPTIONS.ollama.defaultAddress).toBe("http://localhost:11434/v1");
    expect(AI_PROVIDER_OPTIONS.lmstudio.defaultAddress).toBe("http://localhost:1234/v1");
    expect(AI_PROVIDER_OPTIONS.compatible).toMatchObject({ editableAddress: true, defaultAddress: "", keyRequired: false, kind: "other" });
    expect(AI_PROVIDER_OPTIONS.anthropic).toMatchObject({ editableAddress: false, keyRequired: true, kind: "cloud" });
    expect(AI_PROVIDER_OPTIONS.openai.keyUrl).toBe("https://platform.openai.com/api-keys");
    expect(AI_PROVIDER_OPTIONS.ollama.keyUrl).toBeNull();
  });
});

describe("requests", () => {
  it("fetchAISettings: GET with bearer token, no body, no-store", async () => {
    vi.mocked(apiFetch).mockResolvedValue(json(view));
    const ctrl = new AbortController();
    await expect(fetchAISettings(ctrl.signal)).resolves.toEqual(view);
    const { url, init, headers } = lastCall();
    expect(url).toBe(`${BASE}/ai/settings`);
    expect(init.method).toBe("GET");
    expect(init.cache).toBe("no-store");
    expect(init.body).toBeUndefined();
    expect(init.signal).toBe(ctrl.signal);
    expect(headers.Authorization).toBe("Bearer tok-123");
  });

  it("testAIConnection: POST, drops undefined and empty fields", async () => {
    vi.mocked(apiFetch).mockResolvedValue(json({ ok: true, models: [{ id: "m", label: "M" }] }));
    const result = await testAIConnection({ provider: "openai", apiKey: "", baseUrl: undefined, useSavedKey: true });
    expect(result).toEqual({ ok: true, models: [{ id: "m", label: "M" }] });
    const { url, init, headers } = lastCall();
    expect(url).toBe(`${BASE}/ai/settings/test`);
    expect(init.method).toBe("POST");
    expect(headers["Content-Type"]).toBe("application/json");
    expect(JSON.parse(init.body as string)).toEqual({ provider: "openai", useSavedKey: true });
  });

  it("testAIConnection: sends a typed key and address", async () => {
    vi.mocked(apiFetch).mockResolvedValue(json({ ok: false, code: "invalid_key", status: 401 }));
    const result = await testAIConnection({ provider: "compatible", apiKey: "sk-1", baseUrl: "http://x/v1" });
    expect(result).toEqual({ ok: false, code: "invalid_key", status: 401 });
    expect(JSON.parse(lastCall().init.body as string)).toEqual({ provider: "compatible", apiKey: "sk-1", baseUrl: "http://x/v1" });
  });

  it("saveAISettings: PUT with only the filled fields", async () => {
    vi.mocked(apiFetch).mockImplementation(async () => json(view));
    await saveAISettings({ provider: "anthropic", model: "claude-x", apiKey: "", useSavedKey: true, maxOutputTokens: undefined });
    const { url, init } = lastCall();
    expect(url).toBe(`${BASE}/ai/settings`);
    expect(init.method).toBe("PUT");
    expect(JSON.parse(init.body as string)).toEqual({ provider: "anthropic", model: "claude-x", useSavedKey: true });
    await saveAISettings({ provider: "openai", model: "m", apiKey: "k", maxOutputTokens: 512, reasoningEffort: "low" });
    expect(JSON.parse(lastCall().init.body as string)).toEqual({ provider: "openai", model: "m", apiKey: "k", maxOutputTokens: 512, reasoningEffort: "low" });
  });

  it("removeAISettings: DELETE without body or content type", async () => {
    vi.mocked(apiFetch).mockResolvedValue(json({ ...view, source: "none", saved: null }));
    await removeAISettings();
    const { url, init, headers } = lastCall();
    expect(url).toBe(`${BASE}/ai/settings`);
    expect(init.method).toBe("DELETE");
    expect(init.body).toBeUndefined();
    expect(headers["Content-Type"]).toBeUndefined();
  });
});

describe("errors and shape validation", () => {
  it("maps non-2xx to AISettingsRequestError with status and code", async () => {
    vi.mocked(apiFetch).mockResolvedValue(json({ message: "secret detail", code: "blocked_address" }, 400));
    const err = await saveAISettings({ provider: "ollama", model: "m" }).catch((e) => e);
    expect(err).toBeInstanceOf(AISettingsRequestError);
    expect(err.status).toBe(400);
    expect(err.code).toBe("blocked_address");
    expect(err.message).not.toContain("secret detail");
  });

  it("keeps the status and leaves the code out when the body has none or is not JSON", async () => {
    vi.mocked(apiFetch).mockResolvedValueOnce(json({ message: "no" }, 403));
    await expect(testAIConnection({ provider: "openai" })).rejects.toMatchObject({ status: 403, code: undefined });
    vi.mocked(apiFetch).mockResolvedValueOnce(new Response("<html>boom</html>", { status: 502 }));
    await expect(fetchAISettings()).rejects.toMatchObject({ status: 502, code: undefined });
  });

  it("keeps status 403 and the visitor code from the test, the save and the removal", async () => {
    const visitor = () =>
      json({ statusCode: 403, error: "Forbidden", message: "This account cannot store assistant settings", code: "visitor_account" }, 403);
    const expected = { status: 403, code: "visitor_account" };
    vi.mocked(apiFetch).mockResolvedValueOnce(visitor());
    await expect(testAIConnection({ provider: "openai", apiKey: "k" })).rejects.toMatchObject(expected);
    vi.mocked(apiFetch).mockResolvedValueOnce(visitor());
    await expect(saveAISettings({ provider: "openai", model: "m", apiKey: "k" })).rejects.toMatchObject(expected);
    vi.mocked(apiFetch).mockResolvedValueOnce(visitor());
    const err = await removeAISettings().catch((e) => e);
    expect(err).toBeInstanceOf(AISettingsRequestError);
    expect(err).toMatchObject(expected);
    expect(err.message).not.toContain("cannot store");
  });

  it("treats a 200 that is not JSON as an error", async () => {
    vi.mocked(apiFetch).mockResolvedValue(new Response("nope", { status: 200 }));
    await expect(fetchAISettings()).rejects.toBeInstanceOf(AISettingsRequestError);
  });

  it("rejects unexpected shapes", async () => {
    vi.mocked(apiFetch).mockResolvedValueOnce(json({ canEdit: "yes" }));
    await expect(fetchAISettings()).rejects.toBeInstanceOf(AISettingsRequestError);
    vi.mocked(apiFetch).mockResolvedValueOnce(json({ ...view, saved: { ...view.saved, provider: "mystery" } }));
    await expect(fetchAISettings()).rejects.toBeInstanceOf(AISettingsRequestError);
    vi.mocked(apiFetch).mockResolvedValueOnce(json({ ok: true }));
    await expect(testAIConnection({ provider: "openai" })).rejects.toBeInstanceOf(AISettingsRequestError);
    vi.mocked(apiFetch).mockResolvedValueOnce(json({ ok: false }));
    await expect(testAIConnection({ provider: "openai" })).rejects.toBeInstanceOf(AISettingsRequestError);
    vi.mocked(apiFetch).mockResolvedValueOnce(json([]));
    await expect(removeAISettings()).rejects.toBeInstanceOf(AISettingsRequestError);
  });

  it("accepts a view with no saved configuration and no active model", async () => {
    const none = { canEdit: false, source: "none", active: null, privateHostsAllowed: false, saved: null };
    vi.mocked(apiFetch).mockResolvedValue(json(none));
    await expect(fetchAISettings()).resolves.toEqual(none);
  });
});

describe("message helpers", () => {
  it("assistantProviderName", () => {
    expect(assistantProviderName("anthropic")).toBe(t("ai.settings.providers.anthropic.name"));
    expect(assistantProviderName("lmstudio")).toBe(t("ai.settings.providers.lmstudio.name"));
    expect(assistantProviderName("compatible")).toBe(t("ai.panel.providerCompatible"));
    expect(assistantProviderName("mistral")).toBe("mistral");
  });

  it("settingsErrorMessage", () => {
    expect(settingsErrorMessage("invalid_key")).toBe(t("ai.settings.errors.invalid_key"));
    expect(settingsErrorMessage("forbidden_account")).toBe(t("ai.settings.errors.forbidden_account"));
    expect(settingsErrorMessage("weird")).toBe(t("ai.settings.errors.unknown"));
    expect(settingsErrorMessage(undefined)).toBe(t("ai.settings.errors.unknown"));
  });

  it("chatErrorMessage joins the message and the hint for the role", () => {
    expect(chatErrorMessage("ai_invalid_key", true)).toBe(
      t("ai.panel.errorWithHint", { message: t("ai.panel.errors.ai_invalid_key"), hint: t("ai.panel.errorAdminHint") }),
    );
    expect(chatErrorMessage("ai_quota", false)).toBe(
      t("ai.panel.errorWithHint", { message: t("ai.panel.errors.ai_quota"), hint: t("ai.panel.errorUserHint") }),
    );
    expect(chatErrorMessage("ai_quota", undefined)).toBe(t("ai.panel.errors.ai_quota"));
    expect(chatErrorMessage("nope", true)).toBeNull();
    expect(chatErrorMessage(undefined, true)).toBeNull();
  });
});
