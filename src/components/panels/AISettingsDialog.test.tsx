import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import AISettingsDialog from "./AISettingsDialog";
import { t, tp, type MessageKey } from "@/i18n";
import {
  AI_PROVIDER_IDS,
  AISettingsRequestError,
  removeAISettings,
  saveAISettings,
  settingsErrorMessage,
  testAIConnection,
  type AISettingsView,
  type AITestResult,
} from "@/lib/aiSettings";

vi.mock("@/lib/aiSettings", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/aiSettings")>()),
  fetchAISettings: vi.fn(),
  testAIConnection: vi.fn(),
  saveAISettings: vi.fn(),
  removeAISettings: vi.fn(),
}));

type Saved = NonNullable<AISettingsView["saved"]>;

function savedConfig(over: Partial<Saved> = {}): Saved {
  return {
    provider: "anthropic",
    model: "claude-b",
    baseUrl: null,
    hasKey: true,
    keyHint: "x9Qz",
    keyReadable: true,
    maxOutputTokens: null,
    reasoningEffort: null,
    updatedAt: null,
    updatedBy: null,
    ...over,
  };
}

function makeView(over: Partial<AISettingsView> = {}): AISettingsView {
  return { canEdit: true, source: "none", active: null, privateHostsAllowed: true, saved: null, ...over };
}

const savedView = (over: Partial<Saved> = {}) =>
  makeView({ source: "saved", active: { provider: "anthropic", model: "claude-b" }, saved: savedConfig(over) });

function renderDialog(view: AISettingsView | null, extra: { loadFailed?: boolean; onRetry?: () => void } = {}) {
  const onClose = vi.fn();
  const onSaved = vi.fn();
  render(<AISettingsDialog open view={view} onClose={onClose} onSaved={onSaved} {...extra} />);
  return { onClose, onSaved };
}

const providerName = (id: string) => t(`ai.settings.providers.${id}.name` as MessageKey);
const radio = (id: string) => screen.getByRole("radio", { name: providerName(id) });
const keyInput = () => screen.getByLabelText(t("ai.settings.apiKey"));
const testButton = () => screen.getByRole("button", { name: t("ai.settings.test") });
const saveButton = () => screen.getByRole("button", { name: t("ai.settings.save") });
const modelField = () => screen.getByLabelText(t("ai.settings.model"));
const statusRegion = () => screen.getAllByRole("status").find((el) => el.getAttribute("aria-live") === "polite")!;

const MODELS = [
  { id: "claude-a", label: "Claude A" },
  { id: "claude-b", label: "Claude B" },
];

async function connect(models = MODELS) {
  vi.mocked(testAIConnection).mockResolvedValueOnce({ ok: true, models });
  fireEvent.click(testButton());
  await waitFor(() => expect(statusRegion()).toHaveTextContent(tp("ai.settings.statusConnected", models.length)));
}

beforeEach(() => {
  vi.mocked(testAIConnection).mockReset();
  vi.mocked(saveAISettings).mockReset();
  vi.mocked(removeAISettings).mockReset();
});

describe("structure", () => {
  it("is a named dialog with three numbered sections and six provider radios", () => {
    renderDialog(makeView());
    const dialog = screen.getByRole("dialog", { name: t("ai.settings.title") });
    expect(dialog).toHaveAccessibleDescription(t("ai.settings.intro"));
    const groups = within(dialog).getAllByRole("group").map((g) => g.querySelector("legend")?.textContent);
    expect(groups).toEqual([t("ai.settings.stepProvider"), t("ai.settings.stepConnection"), t("ai.settings.stepModel")]);
    const providers = within(screen.getByRole("group", { name: t("ai.settings.stepProvider") })).getAllByRole("radio");
    expect(providers).toHaveLength(6);
    AI_PROVIDER_IDS.forEach((id, i) => {
      expect(providers[i]).toHaveAccessibleName(providerName(id));
      expect(providers[i]).toHaveAccessibleDescription(t(`ai.settings.providers.${id}.hint` as MessageKey));
    });
    expect(radio("anthropic")).toBeChecked();
    expect(screen.getByRole("button", { name: t("ai.settings.close") })).toBeInTheDocument();
    expect(screen.getByText(t("ai.settings.privacy"))).toBeInTheDocument();
    expect(screen.getByRole("button", { name: t("ai.settings.cancel") })).toBeInTheDocument();
    expect(saveButton()).toHaveAttribute("type", "submit");
    expect(statusRegion()).toHaveTextContent(t("ai.settings.statusUntested"));
    expect(modelField()).toBeDisabled();
    expect(within(modelField() as HTMLElement).getByRole("option")).toHaveTextContent(t("ai.settings.modelPending"));
  });

  it("marks the selected provider card by more than colour", () => {
    renderDialog(makeView());
    const card = radio("anthropic").closest("label")!;
    expect(card.className).toMatch(/has-\[:checked\]:border-2/);
    expect(card.className).toMatch(/forced-colors:has-\[:checked\]:border-\[Highlight\]/);
  });

  it("keeps every field at 16px on small and touch screens", () => {
    renderDialog(makeView({ saved: savedConfig({ provider: "ollama", baseUrl: "http://localhost:11434/v1" }) }));
    const fields = screen.getByRole("dialog").querySelectorAll("input:not([type=radio]), select");
    expect(fields.length).toBeGreaterThan(3);
    fields.forEach((field) => {
      expect(field.className).toMatch(/max-md:text-base/);
      expect(field.className).toMatch(/\[@media\(pointer:coarse\)\]:text-base/);
    });
  });

  it("says that the key link opens another tab", () => {
    renderDialog(makeView());
    expect(screen.getByRole("link", { name: new RegExp(t("ai.settings.whereToGetKey")) })).toHaveAccessibleName(
      `${t("ai.settings.whereToGetKey")} ${t("publish.success.newTab")}`,
    );
  });

  it("starts on the saved provider, else on the active one, and prefills the advanced options", () => {
    renderDialog(makeView({ source: "env", active: { provider: "openai", model: "gpt" } }));
    expect(radio("openai")).toBeChecked();
  });

  it("starts on the saved provider with its address, model and limits", () => {
    renderDialog(
      makeView({
        source: "saved",
        saved: savedConfig({ provider: "ollama", model: "llama3", baseUrl: "http://10.0.0.5:11434/v1", hasKey: false, keyHint: null, maxOutputTokens: 2048 }),
      }),
    );
    expect(radio("ollama")).toBeChecked();
    expect(screen.getByLabelText(t("ai.settings.address"))).toHaveValue("http://10.0.0.5:11434/v1");
    expect(modelField()).toBeEnabled();
    expect(modelField()).toHaveValue("llama3");
    expect(screen.getByLabelText(t("ai.settings.maxOutput"))).toHaveValue(2048);
  });

  it("shows only the loading text and Cancel while the view is null", () => {
    renderDialog(null);
    expect(screen.getByText(t("ai.settings.loading"))).toBeInTheDocument();
    expect(screen.queryByRole("radio")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: t("ai.settings.save") })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: t("ai.settings.cancel") })).toBeInTheDocument();
  });

  it("offers a retry when the panel could not load the settings", () => {
    const onRetry = vi.fn();
    renderDialog(null, { loadFailed: true, onRetry });
    expect(screen.getByRole("alert")).toHaveTextContent(t("ai.settings.loadError"));
    fireEvent.click(screen.getByRole("button", { name: t("ai.settings.retry") }));
    expect(onRetry).toHaveBeenCalledOnce();
  });

  it("starts focus on the checked provider, not on the close button", () => {
    renderDialog(savedView());
    expect(radio("anthropic")).toBeChecked();
    expect(radio("anthropic")).toHaveFocus();
    expect(screen.getByRole("button", { name: t("ai.settings.close") })).not.toHaveFocus();
  });

  it("moves focus to the checked provider when the form replaces the loading text", () => {
    const props = { open: true, onClose: vi.fn(), onSaved: vi.fn() };
    const { rerender } = render(<AISettingsDialog {...props} view={null} />);
    rerender(<AISettingsDialog {...props} view={savedView()} />);
    expect(radio("anthropic")).toHaveFocus();
    expect(screen.getByRole("button", { name: t("ai.settings.close") })).not.toHaveFocus();
  });

  it("refuses accounts that cannot edit", () => {
    renderDialog(makeView({ canEdit: false }));
    expect(screen.getByRole("alert")).toHaveTextContent(t("ai.settings.errors.forbidden_account"));
    expect(screen.queryByRole("radio")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: t("ai.settings.save") })).not.toBeInTheDocument();
  });
});

describe("provider and connection", () => {
  it("shows the address and the optional key label for local providers", () => {
    renderDialog(makeView());
    expect(screen.queryByLabelText(t("ai.settings.address"))).not.toBeInTheDocument();
    expect(keyInput()).toHaveAttribute("type", "password");
    expect(screen.getByRole("link", { name: new RegExp(`^${t("ai.settings.whereToGetKey")}`) })).toHaveAttribute("target", "_blank");
    fireEvent.click(radio("ollama"));
    expect(screen.getByLabelText(t("ai.settings.address"))).toHaveValue("http://localhost:11434/v1");
    expect(screen.getByLabelText(t("ai.settings.apiKeyOptional"))).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: new RegExp(`^${t("ai.settings.whereToGetKey")}`) })).not.toBeInTheDocument();
    expect(screen.getByText(t("ai.settings.localHint"))).toBeInTheDocument();
    fireEvent.click(radio("compatible"));
    expect(screen.getByLabelText(t("ai.settings.address"))).toHaveValue("");
    expect(screen.queryByText(t("ai.settings.localHint"))).not.toBeInTheDocument();
  });

  it("warns that local addresses are blocked when the server does not allow them", () => {
    renderDialog(makeView({ privateHostsAllowed: false }));
    fireEvent.click(radio("lmstudio"));
    expect(radio("lmstudio")).toBeChecked();
    expect(screen.getByText(t("ai.settings.localBlocked"))).toBeInTheDocument();
    expect(screen.queryByText(t("ai.settings.localHint"))).not.toBeInTheDocument();
  });

  it("clears the typed key, the status and the model list when the provider changes", async () => {
    renderDialog(makeView());
    fireEvent.change(keyInput(), { target: { value: "sk-one" } });
    await connect();
    expect(modelField()).toBeEnabled();
    fireEvent.click(radio("openai"));
    expect(keyInput()).toHaveValue("");
    expect(statusRegion()).toHaveTextContent(t("ai.settings.statusUntested"));
    expect(modelField()).toBeDisabled();
  });

  it("resets the test when the key changes", async () => {
    renderDialog(makeView());
    fireEvent.change(keyInput(), { target: { value: "sk-one" } });
    await connect();
    fireEvent.change(keyInput(), { target: { value: "sk-two" } });
    expect(statusRegion()).toHaveTextContent(t("ai.settings.statusUntested"));
  });

  it("shows the saved key line and lets the user replace it or go back", () => {
    renderDialog(savedView());
    expect(screen.getByText(t("ai.settings.savedKey", { hint: "x9Qz" }))).toBeInTheDocument();
    expect(screen.queryByLabelText(t("ai.settings.apiKey"))).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: t("ai.settings.replaceKey") }));
    expect(keyInput()).toHaveFocus();
    fireEvent.click(screen.getByRole("button", { name: t("ai.settings.keepSavedKey") }));
    expect(screen.queryByLabelText(t("ai.settings.apiKey"))).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: t("ai.settings.replaceKey") })).toHaveFocus();
    expect(screen.getByText(t("ai.settings.savedKey", { hint: "x9Qz" }))).toBeInTheDocument();
  });

  it("uses the no-hint line, and asks for a new key when the saved one is unreadable", () => {
    const { unmount } = render(<AISettingsDialog open view={savedView({ keyHint: null })} onClose={vi.fn()} onSaved={vi.fn()} />);
    expect(screen.getByText(t("ai.settings.savedKeyNoHint"))).toBeInTheDocument();
    unmount();
    renderDialog(savedView({ keyReadable: false }));
    expect(screen.getByText(t("ai.settings.savedKeyUnreadable"))).toBeInTheDocument();
    expect(keyInput()).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: t("ai.settings.keepSavedKey") })).not.toBeInTheDocument();
  });
});

describe("connection test", () => {
  it("asks for the key and ties the error to the key field", () => {
    renderDialog(makeView());
    fireEvent.click(testButton());
    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent(t("ai.settings.needKey"));
    expect(keyInput()).toHaveAttribute("aria-invalid", "true");
    expect(keyInput().getAttribute("aria-describedby")).toContain(alert.id);
    expect(keyInput()).toHaveFocus();
    expect(testAIConnection).not.toHaveBeenCalled();
  });

  it("asks for the address and ties the error to the address field", () => {
    renderDialog(makeView());
    fireEvent.click(radio("compatible"));
    fireEvent.click(testButton());
    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent(t("ai.settings.needAddress"));
    expect(screen.getByLabelText(t("ai.settings.address")).getAttribute("aria-describedby")).toContain(alert.id);
    expect(testAIConnection).not.toHaveBeenCalled();
  });

  it("shows Testing while in flight, then Connected with the model count", async () => {
    let resolve!: (value: AITestResult) => void;
    vi.mocked(testAIConnection).mockReturnValueOnce(new Promise((r) => (resolve = r)));
    renderDialog(makeView());
    fireEvent.change(keyInput(), { target: { value: "sk-abc" } });
    fireEvent.click(testButton());
    const busyButton = screen.getByRole("button", { name: t("ai.settings.statusTesting") });
    expect(busyButton).toBeDisabled();
    expect(statusRegion()).toHaveTextContent(t("ai.settings.statusTesting"));
    expect(vi.mocked(testAIConnection).mock.calls[0][0]).toEqual({ provider: "anthropic", apiKey: "sk-abc" });
    expect(vi.mocked(testAIConnection).mock.calls[0][1]).toBeInstanceOf(AbortSignal);
    await act(async () => resolve({ ok: true, models: [MODELS[0]] }));
    expect(statusRegion()).toHaveTextContent(tp("ai.settings.statusConnected", 1));
    expect(testButton()).toBeEnabled();
  });

  it("keeps the same live region mounted across results", async () => {
    renderDialog(makeView());
    const region = statusRegion();
    fireEvent.change(keyInput(), { target: { value: "sk-abc" } });
    await connect();
    expect(statusRegion()).toBe(region);
  });

  it("sends the saved key choice and the address of editable providers", async () => {
    renderDialog(
      makeView({ source: "saved", saved: savedConfig({ provider: "compatible", baseUrl: "https://api.example/v1", model: "m" }) }),
    );
    await connect();
    expect(vi.mocked(testAIConnection).mock.calls[0][0]).toEqual({
      provider: "compatible",
      baseUrl: "https://api.example/v1",
      useSavedKey: true,
    });
  });

  it("maps a failed test to its message", async () => {
    vi.mocked(testAIConnection).mockResolvedValueOnce({ ok: false, code: "invalid_key", status: 401 });
    renderDialog(makeView());
    fireEvent.change(keyInput(), { target: { value: "sk-bad" } });
    fireEvent.click(testButton());
    expect(await screen.findByRole("alert")).toHaveTextContent(settingsErrorMessage("invalid_key"));
    expect(statusRegion()).toHaveTextContent(t("ai.settings.statusFailed"));
  });

  it("ties address errors from the server to the address field", async () => {
    vi.mocked(testAIConnection).mockResolvedValueOnce({ ok: false, code: "blocked_address" });
    renderDialog(makeView());
    fireEvent.click(radio("ollama"));
    fireEvent.click(testButton());
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(t("ai.settings.errors.blocked_address"));
    expect(screen.getByLabelText(t("ai.settings.address")).getAttribute("aria-describedby")).toContain(alert.id);
  });

  it("explains a 403 and any other failure", async () => {
    vi.mocked(testAIConnection).mockRejectedValueOnce(new AISettingsRequestError(403));
    renderDialog(makeView());
    fireEvent.change(keyInput(), { target: { value: "sk-abc" } });
    fireEvent.click(testButton());
    expect(await screen.findByRole("alert")).toHaveTextContent(t("ai.settings.errors.forbidden_account"));
    vi.mocked(testAIConnection).mockRejectedValueOnce(new Error("boom"));
    fireEvent.click(testButton());
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent(t("ai.settings.errors.unknown")));
    expect(statusRegion()).toHaveTextContent(t("ai.settings.statusFailed"));
  });

  it("explains a 429 from the test", async () => {
    vi.mocked(testAIConnection).mockRejectedValueOnce(new AISettingsRequestError(429));
    renderDialog(makeView());
    fireEvent.change(keyInput(), { target: { value: "sk-abc" } });
    fireEvent.click(testButton());
    expect(await screen.findByRole("alert")).toHaveTextContent(t("ai.settings.errors.too_many_requests"));
  });

  it("runs the test, not the save, when Enter is pressed in the key field", async () => {
    vi.mocked(testAIConnection).mockResolvedValueOnce({ ok: true, models: MODELS });
    renderDialog(makeView());
    fireEvent.change(keyInput(), { target: { value: "sk-abc" } });
    fireEvent.keyDown(keyInput(), { key: "Enter" });
    await waitFor(() => expect(testAIConnection).toHaveBeenCalledOnce());
    expect(saveAISettings).not.toHaveBeenCalled();
  });

  it("never puts the typed key in announced text", async () => {
    renderDialog(makeView());
    fireEvent.change(keyInput(), { target: { value: "sk-secret-123" } });
    await connect();
    vi.mocked(testAIConnection).mockResolvedValueOnce({ ok: false, code: "invalid_key" });
    fireEvent.click(testButton());
    await screen.findByRole("alert");
    const announced = [...document.querySelectorAll(".sr-only, [role=status], [role=alert]")].map((el) => el.textContent ?? "");
    expect(announced.length).toBeGreaterThan(0);
    for (const text of announced) expect(text).not.toContain("sk-secret-123");
  });
});

describe("model", () => {
  it("fills the select from the test and keeps the saved model selected", async () => {
    renderDialog(savedView());
    expect(modelField()).toHaveValue("claude-b");
    await connect();
    const options = within(modelField() as HTMLElement).getAllByRole("option");
    expect(options.map((o) => o.textContent)).toEqual(["Claude A", "Claude B"]);
    expect(modelField()).toHaveValue("claude-b");
  });

  it("selects the first model when the current one is not listed", async () => {
    renderDialog(makeView());
    fireEvent.change(keyInput(), { target: { value: "sk-abc" } });
    await connect();
    expect(modelField()).toHaveValue("claude-a");
  });

  it("switches to manual entry when the provider returns no models", async () => {
    renderDialog(makeView());
    fireEvent.change(keyInput(), { target: { value: "sk-abc" } });
    await connect([]);
    expect(modelField().tagName).toBe("INPUT");
    expect(modelField()).toHaveAttribute("placeholder", t("ai.settings.modelNamePlaceholder"));
    expect(screen.getByText(t("ai.settings.noModels"))).toBeInTheDocument();
  });

  it("toggles between the list and manual entry", async () => {
    renderDialog(savedView());
    fireEvent.click(screen.getByRole("button", { name: t("ai.settings.typeModel") }));
    expect(modelField().tagName).toBe("INPUT");
    expect(modelField()).toHaveFocus();
    fireEvent.click(screen.getByRole("button", { name: t("ai.settings.pickModel") }));
    expect(modelField().tagName).toBe("SELECT");
  });
});

describe("advanced options", () => {
  it("is collapsed behind a disclosure button and enables reasoning only for OpenAI", () => {
    renderDialog(makeView());
    const toggle = screen.getByRole("button", { name: t("ai.settings.advanced") });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByLabelText(t("ai.settings.maxOutput"))).not.toBeVisible();
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(document.getElementById(toggle.getAttribute("aria-controls")!)).toBeVisible();
    expect(screen.getByLabelText(t("ai.settings.reasoning"))).toBeDisabled();
    fireEvent.click(radio("openai"));
    expect(screen.getByLabelText(t("ai.settings.reasoning"))).toBeEnabled();
    expect(screen.queryByRole("button", { name: t("ai.settings.remove") })).not.toBeInTheDocument();
  });
});

describe("save", () => {
  it("requires a successful test for a new connection", () => {
    renderDialog(makeView());
    fireEvent.change(keyInput(), { target: { value: "sk-abc" } });
    fireEvent.click(saveButton());
    expect(screen.getByRole("alert")).toHaveTextContent(t("ai.settings.needTest"));
    expect(saveAISettings).not.toHaveBeenCalled();
  });

  it("saves a cloud provider with the typed key and announces the model label", async () => {
    const next = savedView({ model: "claude-a" });
    vi.mocked(saveAISettings).mockResolvedValueOnce(next);
    const { onSaved, onClose } = renderDialog(makeView());
    fireEvent.change(keyInput(), { target: { value: "sk-abc" } });
    await connect();
    fireEvent.click(saveButton());
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith(next, t("ai.settings.saved", { model: "Claude A" })));
    expect(vi.mocked(saveAISettings).mock.calls[0][0]).toEqual({ provider: "anthropic", model: "claude-a", apiKey: "sk-abc" });
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("saves Ollama without a key, with the address", async () => {
    vi.mocked(saveAISettings).mockResolvedValueOnce(makeView());
    const { onSaved } = renderDialog(makeView());
    fireEvent.click(radio("ollama"));
    await connect([{ id: "llama3", label: "llama3" }]);
    fireEvent.click(saveButton());
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(vi.mocked(saveAISettings).mock.calls[0][0]).toEqual({
      provider: "ollama",
      model: "llama3",
      baseUrl: "http://localhost:11434/v1",
    });
  });

  it("saves an unchanged saved connection with only the model changed, without a test", async () => {
    vi.mocked(saveAISettings).mockResolvedValueOnce(savedView({ model: "claude-c" }));
    const { onSaved } = renderDialog(savedView());
    fireEvent.click(screen.getByRole("button", { name: t("ai.settings.typeModel") }));
    fireEvent.change(modelField(), { target: { value: "claude-c" } });
    fireEvent.click(saveButton());
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(testAIConnection).not.toHaveBeenCalled();
    const payload = vi.mocked(saveAISettings).mock.calls[0][0];
    expect(payload).toEqual({ provider: "anthropic", model: "claude-c", useSavedKey: true });
    expect(payload).not.toHaveProperty("apiKey");
  });

  it("sends the limit and the OpenAI reasoning effort when set", async () => {
    vi.mocked(saveAISettings).mockResolvedValueOnce(makeView());
    renderDialog(savedView({ provider: "openai", model: "gpt-x" }));
    fireEvent.click(screen.getByRole("button", { name: t("ai.settings.advanced") }));
    fireEvent.change(screen.getByLabelText(t("ai.settings.maxOutput")), { target: { value: "4096" } });
    fireEvent.change(screen.getByLabelText(t("ai.settings.reasoning")), { target: { value: "high" } });
    fireEvent.click(saveButton());
    await waitFor(() => expect(saveAISettings).toHaveBeenCalledOnce());
    expect(vi.mocked(saveAISettings).mock.calls[0][0]).toEqual({
      provider: "openai",
      model: "gpt-x",
      useSavedKey: true,
      maxOutputTokens: 4096,
      reasoningEffort: "high",
    });
  });

  it("rejects an invalid limit and ties the error to the field", () => {
    renderDialog(savedView());
    fireEvent.click(screen.getByRole("button", { name: t("ai.settings.advanced") }));
    const limit = screen.getByLabelText(t("ai.settings.maxOutput"));
    fireEvent.change(limit, { target: { value: "100" } });
    fireEvent.click(saveButton());
    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent(t("ai.settings.maxOutputInvalid"));
    expect(limit.getAttribute("aria-describedby")).toContain(alert.id);
    expect(saveAISettings).not.toHaveBeenCalled();
  });

  it("asks for a model when none is chosen", () => {
    renderDialog(savedView());
    fireEvent.click(screen.getByRole("button", { name: t("ai.settings.typeModel") }));
    fireEvent.change(modelField(), { target: { value: "  " } });
    fireEvent.click(saveButton());
    expect(screen.getByRole("alert")).toHaveTextContent(t("ai.settings.needModel"));
    expect(saveAISettings).not.toHaveBeenCalled();
  });

  it("maps save errors, including 403", async () => {
    vi.mocked(saveAISettings).mockRejectedValueOnce(new AISettingsRequestError(400, "saved_key_mismatch"));
    const { onSaved, onClose } = renderDialog(savedView());
    fireEvent.click(saveButton());
    expect(await screen.findByRole("alert")).toHaveTextContent(t("ai.settings.errors.saved_key_mismatch"));
    vi.mocked(saveAISettings).mockRejectedValueOnce(new AISettingsRequestError(403, "forbidden"));
    fireEvent.click(saveButton());
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent(t("ai.settings.errors.forbidden_account")));
    expect(onSaved).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("explains a 429 from the save", async () => {
    vi.mocked(saveAISettings).mockRejectedValueOnce(new AISettingsRequestError(429));
    const { onClose } = renderDialog(savedView());
    fireEvent.click(saveButton());
    expect(await screen.findByRole("alert")).toHaveTextContent(t("ai.settings.errors.too_many_requests"));
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe("focus after a failed request", () => {
  it("returns focus to Guardar after a failed save", async () => {
    let reject!: (reason: unknown) => void;
    vi.mocked(saveAISettings).mockReturnValueOnce(new Promise((_, r) => (reject = r)));
    renderDialog(savedView());
    // A browser drops focus from the button once it is disabled; jsdom cannot blur a disabled button, so start from <body>.
    act(() => (document.activeElement as HTMLElement).blur());
    fireEvent.click(saveButton());
    expect(screen.getByRole("button", { name: t("ai.settings.saving") })).toBeDisabled();
    expect(document.activeElement).toBe(document.body);
    await act(async () => reject(new AISettingsRequestError(403, "forbidden")));
    expect(saveButton()).toHaveFocus();
  });

  it("returns focus to the remove button after a failed removal", async () => {
    let reject!: (reason: unknown) => void;
    vi.mocked(removeAISettings).mockReturnValueOnce(new Promise((_, r) => (reject = r)));
    renderDialog(savedView());
    fireEvent.click(screen.getByRole("button", { name: t("ai.settings.advanced") }));
    const remove = screen.getByRole("button", { name: t("ai.settings.remove") });
    remove.focus();
    fireEvent.click(remove);
    const confirm = screen.getByRole("dialog", { name: t("ai.settings.removeTitle") });
    fireEvent.click(within(confirm).getByRole("button", { name: t("ai.settings.removeConfirm") }));
    expect(document.activeElement).toBe(document.body);
    await act(async () => reject(new AISettingsRequestError(500)));
    expect(screen.getByRole("alert")).toBeInTheDocument();
    expect(remove).toHaveFocus();
  });
});

describe("remove", () => {
  it("asks for confirmation, removes and announces", async () => {
    const next = makeView({ source: "env", active: { provider: "anthropic", model: "env-model" } });
    vi.mocked(removeAISettings).mockResolvedValueOnce(next);
    const { onSaved, onClose } = renderDialog(savedView());
    fireEvent.click(screen.getByRole("button", { name: t("ai.settings.advanced") }));
    const remove = screen.getByRole("button", { name: t("ai.settings.remove") });
    expect(remove).toHaveAccessibleDescription(t("ai.settings.removeHint"));
    fireEvent.click(remove);
    const confirm = screen.getByRole("dialog", { name: t("ai.settings.removeTitle") });
    expect(confirm).toHaveAccessibleDescription(t("ai.settings.removeMessage"));
    expect(removeAISettings).not.toHaveBeenCalled();
    fireEvent.click(within(confirm).getByRole("button", { name: t("ai.settings.removeConfirm") }));
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith(next, t("ai.settings.removed")));
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("explains a 429 from the removal", async () => {
    vi.mocked(removeAISettings).mockRejectedValueOnce(new AISettingsRequestError(429));
    const { onClose } = renderDialog(savedView());
    fireEvent.click(screen.getByRole("button", { name: t("ai.settings.advanced") }));
    fireEvent.click(screen.getByRole("button", { name: t("ai.settings.remove") }));
    const confirm = screen.getByRole("dialog", { name: t("ai.settings.removeTitle") });
    fireEvent.click(within(confirm).getByRole("button", { name: t("ai.settings.removeConfirm") }));
    expect(await screen.findByRole("alert")).toHaveTextContent(t("ai.settings.errors.too_many_requests"));
    expect(onClose).not.toHaveBeenCalled();
  });

  it("does nothing when the confirmation is cancelled", () => {
    renderDialog(savedView());
    fireEvent.click(screen.getByRole("button", { name: t("ai.settings.advanced") }));
    fireEvent.click(screen.getByRole("button", { name: t("ai.settings.remove") }));
    const confirm = screen.getByRole("dialog", { name: t("ai.settings.removeTitle") });
    fireEvent.click(within(confirm).getByRole("button", { name: t("ai.settings.cancel") }));
    expect(screen.queryByRole("dialog", { name: t("ai.settings.removeTitle") })).not.toBeInTheDocument();
    expect(removeAISettings).not.toHaveBeenCalled();
  });
});

describe("visitor accounts", () => {
  // What the request functions throw when the server answers 403 with `code: "visitor_account"`.
  const visitor = () => new AISettingsRequestError(403, "visitor_account");

  it("explains a visitor 403 from the test", async () => {
    vi.mocked(testAIConnection).mockRejectedValueOnce(visitor());
    renderDialog(makeView());
    fireEvent.change(keyInput(), { target: { value: "sk-abc" } });
    fireEvent.click(testButton());
    expect(await screen.findByRole("alert")).toHaveTextContent(t("ai.settings.errors.forbidden_account"));
    expect(statusRegion()).toHaveTextContent(t("ai.settings.statusFailed"));
  });

  it("explains a visitor 403 from the save and keeps the window open", async () => {
    vi.mocked(saveAISettings).mockRejectedValueOnce(visitor());
    const { onSaved, onClose } = renderDialog(savedView());
    fireEvent.click(saveButton());
    expect(await screen.findByRole("alert")).toHaveTextContent(t("ai.settings.errors.forbidden_account"));
    expect(onSaved).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("explains a visitor 403 from the removal and keeps the window open", async () => {
    vi.mocked(removeAISettings).mockRejectedValueOnce(visitor());
    const { onSaved, onClose } = renderDialog(savedView());
    fireEvent.click(screen.getByRole("button", { name: t("ai.settings.advanced") }));
    fireEvent.click(screen.getByRole("button", { name: t("ai.settings.remove") }));
    const confirm = screen.getByRole("dialog", { name: t("ai.settings.removeTitle") });
    fireEvent.click(within(confirm).getByRole("button", { name: t("ai.settings.removeConfirm") }));
    expect(await screen.findByRole("alert")).toHaveTextContent(t("ai.settings.errors.forbidden_account"));
    expect(onSaved).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe("closing", () => {
  it("closes with Escape, Cancel and the close button without saving", () => {
    const { onClose } = renderDialog(savedView());
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    fireEvent.click(screen.getByRole("button", { name: t("ai.settings.cancel") }));
    fireEvent.click(screen.getByRole("button", { name: t("ai.settings.close") }));
    expect(onClose).toHaveBeenCalledTimes(3);
    expect(saveAISettings).not.toHaveBeenCalled();
  });

  it("ignores closing while a request is in flight", async () => {
    vi.mocked(saveAISettings).mockReturnValueOnce(new Promise(() => {}));
    const { onClose } = renderDialog(savedView());
    fireEvent.click(saveButton());
    expect(await screen.findByRole("button", { name: t("ai.settings.saving") })).toBeDisabled();
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    fireEvent.click(screen.getByRole("button", { name: t("ai.settings.cancel") }));
    fireEvent.click(screen.getByRole("button", { name: t("ai.settings.close") }));
    fireEvent.click(screen.getByTestId("modal-backdrop"));
    expect(onClose).not.toHaveBeenCalled();
  });

  it("renders nothing when closed and aborts a test in flight on unmount", () => {
    vi.mocked(testAIConnection).mockReturnValueOnce(new Promise(() => {}));
    const { unmount } = render(<AISettingsDialog open view={savedView()} onClose={vi.fn()} onSaved={vi.fn()} />);
    fireEvent.click(testButton());
    const signal = vi.mocked(testAIConnection).mock.calls[0][1]!;
    expect(signal.aborted).toBe(false);
    unmount();
    expect(signal.aborted).toBe(true);
    render(<AISettingsDialog open={false} view={savedView()} onClose={vi.fn()} onSaved={vi.fn()} />);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});
