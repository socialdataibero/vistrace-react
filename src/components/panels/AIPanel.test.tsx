import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Profiler, useLayoutEffect, useState, type ComponentProps } from "react";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import AIPanel, { type AIAssistantStatus } from "./AIPanel";
import { apiFetch } from "@/lib/session";
import { fetchAISettings, saveAISettings, testAIConnection, assistantProviderName, type AISettingsView } from "@/lib/aiSettings";
import userEvent from "@testing-library/user-event";
import { t, tp } from "@/i18n";
import { displayPageName } from "@/i18n/display";
import { humanizeError } from "@/lib/errorMessages";
import { getNodeKindLabel } from "@/lib/nodeKinds";
import { formatCombo, isMacPlatform } from "@/lib/shortcutsCatalog";
import { buildAIGraphContextNodes } from "@/lib/aiGraph";
import { dagStoreApi } from "@/stores/dagStore";
import { dataStoreApi } from "@/stores/dataStore";
import { canvasStoreApi } from "@/stores/canvasStore";
import { useUIStore } from "@/stores/uiStore";
import { useAssistantSettings } from "@/hooks/useAssistantSettings";
import { forgetCodeChartReport, reportCodeChartState } from "@/components/nodes/chart/sandbox/codeChartReports";
import type { DAGNode } from "@/engine/types";
import type { DataTable } from "@/types/data";

vi.mock("@/lib/session", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/session")>()),
  apiFetch: vi.fn(),
}));

// Passes through; counting its calls counts the renders of the panel itself.
vi.mock("@/hooks/useAssistantSettings", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/hooks/useAssistantSettings")>();
  return { ...actual, useAssistantSettings: vi.fn(actual.useAssistantSettings) };
});

vi.mock("@/lib/aiSettings", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/aiSettings")>()),
  fetchAISettings: vi.fn(),
  testAIConnection: vi.fn(),
  saveAISettings: vi.fn(),
  removeAISettings: vi.fn(),
}));

// Braces: a function returned from beforeEach runs as its teardown, and the reset returns the mock itself.
beforeEach(() => {
  vi.mocked(apiFetch).mockReset();
  // The assistant settings stay pending unless a test answers them, so apiFetch only sees the chat.
  vi.mocked(fetchAISettings).mockReset();
  vi.mocked(fetchAISettings).mockImplementation(() => new Promise<AISettingsView>(() => {}));
  vi.mocked(saveAISettings).mockReset();
});
afterEach(() => vi.restoreAllMocks());

function send(text: string) {
  fireEvent.change(screen.getByLabelText(t("ai.panel.inputLabel")), { target: { value: text } });
  fireEvent.click(screen.getByRole("button", { name: t("ai.panel.send") }));
}

describe("AIPanel", () => {
  it("is a named region with a heading, a named close button and a polite message log", () => {
    render(<AIPanel onApplyPlan={vi.fn()} />);
    const region = screen.getByRole("region", { name: t("ai.panel.title") });
    expect(region).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: t("ai.panel.title") })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: t("ai.panel.close") })).toBeInTheDocument();
    expect(screen.getByRole("log", { name: t("ai.panel.messagesLabel") })).toHaveAttribute("aria-live", "polite");
  });

  it("explains that the assistant is unavailable instead of showing the raw server error", async () => {
    vi.mocked(apiFetch).mockResolvedValue(
      new Response(JSON.stringify({ statusCode: 500, message: "ANTHROPIC_API_KEY environment variable is not set", error: "Internal Server Error" }), { status: 500 }),
    );
    render(<AIPanel onApplyPlan={vi.fn()} />);
    send("Hola");
    await waitFor(() => expect(screen.getByText(t("ai.panel.unavailable"))).toBeInTheDocument());
    expect(screen.queryByText(/Internal Server Error/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Error:/)).not.toBeInTheDocument();
  });
});

// ---------------------------------------------------------------------------------------------------------
// Keeping the conversation, minimizing, the prompt box.

type PanelProps = Partial<ComponentProps<typeof AIPanel>>;

const ventas: DataTable = {
  name: "ventas",
  rowCount: 10,
  columns: [
    { name: "estado", type: "VARCHAR", nullable: false },
    { name: "total", type: "DOUBLE", nullable: false },
  ],
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status });
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

/** apiFetch answers only when the test says so. */
function pendingFetch() {
  const pending = deferred<Response>();
  vi.mocked(apiFetch).mockImplementation(() => pending.promise);
  return pending;
}

function prompt() {
  return screen.getByRole("textbox", { name: t("ai.panel.inputLabel") }) as HTMLTextAreaElement;
}

function statusRegion() {
  return screen.getByRole("status");
}

const restoreName = new RegExp(t("ai.panel.title"));

function node(id: string, pageId: string, tableName = "ventas"): DAGNode {
  return { id, type: "from", config: { tableName } as DAGNode["config"], inputIds: [], result: null, status: "idle", pageId };
}

let originalNodes: ReturnType<typeof dagStoreApi.getState>["nodes"];
let originalTables: DataTable[];
let originalPageId: string;

beforeEach(() => {
  originalNodes = dagStoreApi.getState().nodes;
  originalTables = dataStoreApi.getState().tables;
  originalPageId = canvasStoreApi.getState().currentPageId;
});

afterEach(() => {
  dagStoreApi.setState({ nodes: originalNodes });
  dataStoreApi.setState({ tables: originalTables });
  canvasStoreApi.setState({ currentPageId: originalPageId });
});

/** Holds `minimized` like CanvasApp does. */
function Harness(props: PanelProps) {
  const [minimized, setMinimized] = useState(false);
  return <AIPanel onApplyPlan={vi.fn(async () => [])} minimized={minimized} onMinimizedChange={setMinimized} {...props} />;
}

describe("AIPanel footer", () => {
  it("does not say that conversations are collected, and shows the footer only with usage", async () => {
    vi.mocked(apiFetch).mockResolvedValue(json({ reply: "Listo", usage: { input_tokens: 3, output_tokens: 4 } }));
    render(<AIPanel onApplyPlan={vi.fn()} />);
    expect(screen.queryByText(/Se recopilan todas las conversaciones/)).toBeNull();
    const footerOf = (el: HTMLElement) => el.closest(".border-t");
    expect(document.querySelector(".vt-ai-chat > .border-t.px-3.py-2")).toBeNull();
    send("Hola");
    const usage = await screen.findByText(t("ai.panel.tokens", { count: 7 }));
    expect(footerOf(usage)).toHaveClass("px-3", "py-2", "border-t", "border-slate-200");
    expect(screen.queryByText(/Se recopilan todas las conversaciones/)).toBeNull();
  });
});

describe("AIPanel keeps the conversation", () => {
  it("keeps messages, usage and the draft when it is minimized and restored, or hidden and shown", async () => {
    vi.mocked(apiFetch).mockResolvedValue(json({ reply: "Listo", usage: { input_tokens: 10, output_tokens: 5 } }));
    const onApplyPlan = vi.fn(async () => []);
    const { rerender } = render(<AIPanel onApplyPlan={onApplyPlan} />);
    send("Hola");
    await screen.findByText("Listo");
    fireEvent.change(prompt(), { target: { value: "Siguiente pregunta" } });

    const expectConversation = () => {
      expect(screen.getByText("Hola")).toBeInTheDocument();
      expect(screen.getByText("Listo")).toBeInTheDocument();
      expect(screen.getByText(t("ai.panel.tokens", { count: 15 }))).toBeInTheDocument();
      expect(prompt()).toHaveValue("Siguiente pregunta");
    };

    rerender(<AIPanel onApplyPlan={onApplyPlan} minimized />);
    expect(screen.queryByRole("log")).toBeNull();
    rerender(<AIPanel onApplyPlan={onApplyPlan} minimized={false} />);
    expectConversation();

    rerender(<AIPanel onApplyPlan={onApplyPlan} open={false} />);
    expect(screen.queryByRole("log")).toBeNull();
    expect(screen.queryByRole("button")).toBeNull();
    rerender(<AIPanel onApplyPlan={onApplyPlan} open />);
    expectConversation();
  });

  it("has an always-mounted polite status region in every view", () => {
    const { rerender } = render(<AIPanel onApplyPlan={vi.fn()} />);
    const region = statusRegion();
    expect(region).toHaveAttribute("aria-live", "polite");
    rerender(<AIPanel onApplyPlan={vi.fn()} minimized />);
    expect(statusRegion()).toBe(region);
    rerender(<AIPanel onApplyPlan={vi.fn()} open={false} />);
    expect(statusRegion()).toBe(region);
  });
});

describe("AIPanel header", () => {
  it("minimizes, and closes without erasing the conversation", async () => {
    vi.mocked(apiFetch).mockResolvedValue(json({ reply: "Listo" }));
    const onMinimizedChange = vi.fn();
    const onClose = vi.fn();
    render(<AIPanel onApplyPlan={vi.fn()} onMinimizedChange={onMinimizedChange} onClose={onClose} />);

    fireEvent.click(screen.getByRole("button", { name: t("ai.panel.minimize") }));
    expect(onMinimizedChange).toHaveBeenCalledWith(true);

    send("Hola");
    await screen.findByText("Listo");
    fireEvent.click(screen.getByRole("button", { name: t("ai.panel.close") }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(screen.getByText("Hola")).toBeInTheDocument();
    expect(statusRegion()).toHaveTextContent(t("ai.panel.closedKept"));
  });

  it("orders the header controls: new conversation, minimize, close", async () => {
    vi.mocked(apiFetch).mockResolvedValue(json({ reply: "Listo" }));
    render(<AIPanel onApplyPlan={vi.fn()} />);
    send("Hola");
    await screen.findByText("Listo");
    const heading = screen.getByRole("heading", { level: 2 });
    const header = heading.closest("section")!.firstElementChild as HTMLElement;
    const names = Array.from(header.querySelectorAll("button")).map((button) => button.textContent || button.getAttribute("aria-label"));
    expect(names).toEqual([t("ai.panel.newConversation"), t("ai.panel.minimize"), t("ai.panel.close")]);
  });

  it("offers a new conversation only when there are messages, and not while waiting", async () => {
    const pending = pendingFetch();
    render(<AIPanel onApplyPlan={vi.fn()} />);
    expect(screen.queryByRole("button", { name: t("ai.panel.newConversation") })).toBeNull();
    send("Hola");
    expect(screen.getByRole("button", { name: t("ai.panel.newConversation") })).toBeDisabled();
    await act(async () => pending.resolve(json({ reply: "Listo" })));
    expect(screen.getByRole("button", { name: t("ai.panel.newConversation") })).toBeEnabled();
  });

  it("cancelling the new conversation keeps everything and returns focus to the button", async () => {
    vi.mocked(apiFetch).mockResolvedValue(json({ reply: "Listo", usage: { input_tokens: 1, output_tokens: 1 } }));
    render(<AIPanel onApplyPlan={vi.fn()} />);
    send("Hola");
    await screen.findByText("Listo");
    const button = screen.getByRole("button", { name: t("ai.panel.newConversation") });
    act(() => button.focus());
    fireEvent.click(button);
    expect(screen.getByRole("dialog", { name: t("ai.panel.newConversationTitle") })).toHaveAccessibleDescription(
      t("ai.panel.newConversationMessage"),
    );
    fireEvent.click(screen.getByRole("button", { name: t("common.actions.cancel") }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByText("Hola")).toBeInTheDocument();
    expect(screen.getByText(t("ai.panel.tokens", { count: 2 }))).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole("button", { name: t("ai.panel.newConversation") })).toHaveFocus());
  });

  it("confirming the new conversation clears messages and usage, keeps the draft and focuses the prompt", async () => {
    vi.mocked(apiFetch).mockResolvedValue(json({ reply: "Listo", usage: { input_tokens: 1, output_tokens: 1 } }));
    render(<AIPanel onApplyPlan={vi.fn()} />);
    send("Hola");
    await screen.findByText("Listo");
    fireEvent.change(prompt(), { target: { value: "Borrador" } });
    const button = screen.getByRole("button", { name: t("ai.panel.newConversation") });
    act(() => button.focus());
    fireEvent.click(button);
    fireEvent.click(screen.getByRole("button", { name: t("ai.panel.newConversationConfirm") }));

    expect(screen.queryByText("Hola")).toBeNull();
    expect(screen.queryByText("Listo")).toBeNull();
    expect(screen.queryByText(t("ai.panel.tokens", { count: 2 }))).toBeNull();
    expect(prompt()).toHaveValue("Borrador");
    await waitFor(() => expect(prompt()).toHaveFocus());
    expect(statusRegion()).toHaveTextContent(t("ai.panel.newConversationDone"));
  });
});

describe("AIPanel minimized bar", () => {
  it("shows a one-line bar with a restore button instead of the conversation", () => {
    const onMinimizedChange = vi.fn();
    const onClose = vi.fn();
    render(<AIPanel onApplyPlan={vi.fn()} minimized onMinimizedChange={onMinimizedChange} onClose={onClose} />);
    expect(screen.queryByRole("log")).toBeNull();
    expect(screen.queryByRole("textbox")).toBeNull();
    const restore = screen.getByRole("button", { name: restoreName });
    expect(restore).toHaveAttribute("aria-expanded", "false");
    expect(restore).toHaveAccessibleName(`${t("ai.panel.restorePrefix")} ${t("ai.panel.title")}`);
    expect(restore.closest(".vt-ai-bar")).not.toBeNull();
    fireEvent.click(restore);
    expect(onMinimizedChange).toHaveBeenCalledWith(false);
    fireEvent.click(screen.getByRole("button", { name: t("ai.panel.close") }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(statusRegion()).toHaveTextContent(t("ai.panel.closedKept"));
  });

  it("says when the assistant is thinking and when there is an unseen answer", async () => {
    const pending = pendingFetch();
    const { rerender } = render(<AIPanel onApplyPlan={vi.fn()} />);
    send("Hola");
    rerender(<AIPanel onApplyPlan={vi.fn()} minimized />);
    const restore = screen.getByRole("button", { name: restoreName });
    expect(restore).toHaveTextContent(t("ai.panel.thinking"));
    expect(restore).toHaveAccessibleName(`${t("ai.panel.restorePrefix")} ${t("ai.panel.title")} ${t("ai.panel.thinking")}`);
    // The bar keeps a two-line height so it does not jump when the status appears.
    expect(restore).toHaveClass("min-h-[37px]");
    // The status gets a line of its own under the title: sharing one truncating row cut «Espera tu permiso» in the bar.
    const status = within(restore).getByText(t("ai.panel.thinking"));
    const title = within(restore).getByText(t("ai.panel.title"), { selector: "span.truncate" });
    expect(status.parentElement).toBe(title.parentElement);
    expect(status.parentElement).toHaveClass("flex-col");
    await act(async () => pending.resolve(json({ reply: "Listo" })));
    expect(screen.getByRole("button", { name: restoreName })).toHaveTextContent(t("ai.panel.unread"));
  });

  it("moves focus to the restore button after minimizing and to the prompt after restoring", () => {
    render(<Harness />);
    fireEvent.click(screen.getByRole("button", { name: t("ai.panel.minimize") }));
    const restore = screen.getByRole("button", { name: restoreName });
    expect(restore).toHaveFocus();
    fireEvent.click(restore);
    expect(prompt()).toHaveFocus();
  });
});

describe("AIPanel requests in flight", () => {
  const plan = { nodes: [{ id: "fuente", type: "from", config: { tableName: "ventas" } }], edges: [] };

  it.each([
    ["minimized", { minimized: true }],
    ["hidden", { open: false }],
  ] as const)("finishes a request while %s and marks the answer as unseen", async (_view, hiddenProps) => {
    dataStoreApi.setState({ tables: [ventas] });
    const pending = pendingFetch();
    const onApplyPlan = vi.fn(async () => []);
    const onStatusChange = vi.fn<(status: AIAssistantStatus) => void>();
    const { rerender } = render(<AIPanel onApplyPlan={onApplyPlan} onStatusChange={onStatusChange} />);
    send("Crea una fuente");
    rerender(<AIPanel onApplyPlan={onApplyPlan} onStatusChange={onStatusChange} {...hiddenProps} />);

    await act(async () => pending.resolve(json({ reply: "Agregué la fuente", plan })));
    expect(onApplyPlan).not.toHaveBeenCalled();
    expect(statusRegion()).toHaveTextContent(t("ai.panel.proposal.arrivedHidden"));
    const statuses = onStatusChange.mock.calls.map(([status]) => status);
    expect(statuses.indexOf("working")).toBeGreaterThan(-1);
    expect(statuses.lastIndexOf("waiting")).toBeGreaterThan(statuses.indexOf("working"));
    expect(statuses.at(-1)).toBe("waiting");

    rerender(<AIPanel onApplyPlan={onApplyPlan} onStatusChange={onStatusChange} />);
    expect(screen.getByRole("group", { name: tp("ai.panel.proposal.heading", 1) })).toBeInTheDocument();
    expect(onStatusChange).toHaveBeenLastCalledWith("waiting");
  });

  it("counts an error reply as an answer", async () => {
    const pending = pendingFetch();
    const onStatusChange = vi.fn<(status: AIAssistantStatus) => void>();
    const { rerender } = render(<AIPanel onApplyPlan={vi.fn()} onStatusChange={onStatusChange} />);
    send("Hola");
    rerender(<AIPanel onApplyPlan={vi.fn()} onStatusChange={onStatusChange} minimized />);
    await act(async () => pending.resolve(json({ error: "x" }, 500)));
    expect(onStatusChange).toHaveBeenLastCalledWith("unread");
    expect(screen.getByRole("button", { name: restoreName })).toHaveTextContent(t("ai.panel.unread"));
  });

  it("aborts on unmount and never applies a plan that arrives afterwards", async () => {
    dataStoreApi.setState({ tables: [ventas] });
    const pending = pendingFetch();
    const onApplyPlan = vi.fn(async () => []);
    const { unmount } = render(<AIPanel onApplyPlan={onApplyPlan} />);
    send("Crea una fuente");
    const init = vi.mocked(apiFetch).mock.calls[0][1];
    expect(init?.signal).toBeInstanceOf(AbortSignal);
    expect(init?.signal?.aborted).toBe(false);
    const consoleError = vi.spyOn(console, "error");

    unmount();
    expect(init?.signal?.aborted).toBe(true);
    await act(async () => pending.resolve(json({ reply: "Agregué la fuente", plan })));
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(onApplyPlan).not.toHaveBeenCalled();
    expect(consoleError).not.toHaveBeenCalled();
  });

  it("does not retry an aborted request", async () => {
    vi.mocked(apiFetch).mockImplementation(
      (_input, init) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")));
        }),
    );
    const { unmount } = render(<AIPanel onApplyPlan={vi.fn()} />);
    send("Hola");
    unmount();
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 800));
    });
    expect(apiFetch).toHaveBeenCalledTimes(1);
  });
});

describe("AIPanel prompt box", () => {
  it("is a three-line textarea named by its label and described by the hint", () => {
    render(<AIPanel onApplyPlan={vi.fn()} />);
    const box = prompt();
    expect(box.tagName).toBe("TEXTAREA");
    expect(box).toHaveAttribute("rows", "3");
    expect(box).toHaveAttribute("data-vt-ai-input");
    expect(box).toHaveAttribute("placeholder", t("ai.panel.inputPlaceholder"));
    expect(box).toHaveAccessibleDescription(t("ai.panel.inputHint"));
    expect(screen.getByText(t("ai.panel.inputHint"))).toBeVisible();
  });

  it("keeps the send button in a row below the scrolling textarea, so it never covers the scrollbar", () => {
    render(<AIPanel onApplyPlan={vi.fn()} />);
    const box = prompt();
    const button = screen.getByRole("button", { name: t("ai.panel.send") });
    const frame = box.parentElement as HTMLElement;
    expect(frame).toHaveClass("border", "overflow-hidden");
    expect(box).toHaveClass("border-0");
    expect(frame.contains(button)).toBe(true);
    expect(button.parentElement).not.toBe(frame);
    expect(button.closest("div")?.parentElement).toBe(frame);
    expect(box.contains(button)).toBe(false);
    expect(button).not.toHaveClass("absolute");
    expect(box.compareDocumentPosition(button) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(button).toHaveClass("disabled:cursor-not-allowed");
  });

  it("lets long unbroken words wrap in assistant bubbles", async () => {
    vi.mocked(apiFetch).mockResolvedValue(json({ reply: "a".repeat(200) }));
    render(<AIPanel onApplyPlan={vi.fn()} />);
    send("Hola");
    const reply = await screen.findByText(/a{200}/);
    expect(reply.closest(".chat-bubble-ai")).toHaveClass("break-words");
  });

  it("sends once with Enter and not with Shift+Enter or while composing", async () => {
    vi.mocked(apiFetch).mockResolvedValue(json({ reply: "Listo" }));
    render(<AIPanel onApplyPlan={vi.fn()} />);
    fireEvent.change(prompt(), { target: { value: "Hola" } });

    fireEvent.keyDown(prompt(), { key: "Enter", shiftKey: true });
    fireEvent.keyDown(prompt(), { key: "Enter", isComposing: true });
    fireEvent.keyDown(prompt(), { key: "Enter", keyCode: 229 });
    expect(apiFetch).not.toHaveBeenCalled();
    expect(prompt()).toHaveValue("Hola");

    fireEvent.keyDown(prompt(), { key: "Enter" });
    await screen.findByText("Listo");
    expect(apiFetch).toHaveBeenCalledTimes(1);
    expect(prompt()).toHaveValue("");
  });

  it("lets people write while waiting but sends nothing until the answer arrives", async () => {
    const pending = pendingFetch();
    render(<AIPanel onApplyPlan={vi.fn()} />);
    send("Hola");
    expect(prompt()).toHaveFocus();
    expect(prompt()).not.toBeDisabled();
    fireEvent.change(prompt(), { target: { value: "Otra pregunta" } });
    expect(screen.getByRole("button", { name: t("ai.panel.send") })).toBeDisabled();

    const enter = fireEvent.keyDown(prompt(), { key: "Enter" });
    expect(enter).toBe(false); // default prevented: no stray line break
    expect(apiFetch).toHaveBeenCalledTimes(1);
    expect(prompt()).toHaveValue("Otra pregunta");
    await act(async () => pending.resolve(json({ reply: "Listo" })));
    expect(screen.getByRole("button", { name: t("ai.panel.send") })).toBeEnabled();
  });

  it("does nothing with Enter on a blank draft", () => {
    render(<AIPanel onApplyPlan={vi.fn()} />);
    fireEvent.change(prompt(), { target: { value: "   " } });
    fireEvent.keyDown(prompt(), { key: "Enter" });
    expect(apiFetch).not.toHaveBeenCalled();
    expect(prompt()).toHaveValue("   ");
    expect(screen.getByRole("button", { name: t("ai.panel.send") })).toBeDisabled();
  });

  it("keeps the line breaks people type", async () => {
    vi.mocked(apiFetch).mockResolvedValue(json({ reply: "Listo" }));
    render(<AIPanel onApplyPlan={vi.fn()} />);
    send("Línea uno\nLínea dos");
    await screen.findByText("Listo");
    const bubble = screen.getByText(/Línea uno/);
    expect(bubble).toHaveClass("whitespace-pre-wrap");
    expect(bubble.textContent).toContain("Línea uno\nLínea dos");
  });

  it("does not take focus away from the rest of the app when the answer arrives", async () => {
    const pending = pendingFetch();
    render(
      <>
        <button type="button">Fuera</button>
        <AIPanel onApplyPlan={vi.fn()} />
      </>,
    );
    send("Hola");
    const outside = screen.getByRole("button", { name: "Fuera" });
    act(() => outside.focus());
    await act(async () => pending.resolve(json({ reply: "Listo" })));
    expect(screen.getByText("Listo")).toBeInTheDocument();
    // Wait past any delayed focus call (the old code focused the prompt 100 ms after every answer).
    await act(() => new Promise((resolve) => setTimeout(resolve, 200)));
    expect(outside).toHaveFocus();
  });

  it("returns focus to the prompt after an answer when focus was elsewhere inside the panel", async () => {
    const pending = pendingFetch();
    render(<AIPanel onApplyPlan={vi.fn()} />);
    send("Hola");
    const minimize = screen.getByRole("button", { name: t("ai.panel.minimize") });
    act(() => minimize.focus());
    expect(minimize).toHaveFocus();
    await act(async () => pending.resolve(json({ reply: "Listo" })));
    expect(prompt()).toHaveFocus();
  });

  it("returns focus to the prompt after an answer when nothing had focus", async () => {
    const pending = pendingFetch();
    render(<AIPanel onApplyPlan={vi.fn()} />);
    send("Hola");
    act(() => prompt().blur());
    expect(document.activeElement).toBe(document.body);
    await act(async () => pending.resolve(json({ reply: "Listo" })));
    expect(prompt()).toHaveFocus();
  });
});

describe("AIPanel on short screens (200% zoom, landscape phones)", () => {
  // jsdom has no layout: these check the hooks that keep the conversation readable when the panel is short.
  const css = readFileSync(path.resolve(__dirname, "../../styles/canvas-chrome.css"), "utf8");
  const rule = (selector: string) =>
    css.match(new RegExp(`(?:^|\\n)${selector.replace(/[.]/g, "\\.")}\\s*\\{([^}]*)\\}`))?.[1] ?? "";

  it("gives the message list a floor instead of letting it collapse to its padding", () => {
    render(<AIPanel onApplyPlan={vi.fn()} />);
    const scroller = screen.getByRole("log", { name: t("ai.panel.messagesLabel") }).parentElement!;
    expect(scroller).toHaveClass("vt-ai-log");
    expect(scroller).not.toHaveClass("min-h-0");
    expect(rule(".vt-ai-log")).toMatch(/min-height:\s*6rem/);
  });

  it("draws the focus ring around the whole composer box, not only the textarea", () => {
    render(<AIPanel onApplyPlan={vi.fn()} />);
    const frame = screen.getByRole("textbox", { name: t("ai.panel.inputLabel") }).parentElement as HTMLElement;
    expect(frame).toHaveClass("vt-ai-composer");
    expect(css).toMatch(/\.vt-ai-composer:has\(\.vt-ai-input:focus-visible\)\s*\{[^}]*outline:\s*var\(--vt-focus-width\) solid var\(--vt-focus\)/);
    expect(css).toMatch(/\.vt-ai-composer \.vt-ai-input:focus-visible\s*\{[^}]*outline:\s*none/);
    expect(css).toMatch(/@media \(forced-colors: active\)\s*\{\s*\.vt-ai-composer:has\(\.vt-ai-input:focus-visible\)\s*\{[^}]*outline-color:\s*Highlight/);
  });

  it("lets the panel scroll inside its own box when the floor does not fit", () => {
    expect(rule(".vt-ai-chat")).toMatch(/overflow-y:\s*auto/);
  });
});

describe("AIPanel and the step store", () => {
  it("does not re-render while hidden when the steps change but their number does not", () => {
    const pageId = canvasStoreApi.getState().currentPageId;
    dagStoreApi.setState({ nodes: { a: node("a", pageId) } });
    const onRender = vi.fn();
    render(
      <Profiler id="ai" onRender={onRender}>
        <AIPanel onApplyPlan={vi.fn()} open={false} />
      </Profiler>,
    );
    onRender.mockClear();
    act(() => dagStoreApi.setState({ nodes: { a: { ...node("a", pageId), status: "running" } } }));
    act(() => canvasStoreApi.setState({ currentPageId: "otra-pagina" }));
    expect(onRender).not.toHaveBeenCalled();
  });

  it("sends the same payload as before for the same state", async () => {
    vi.mocked(apiFetch).mockResolvedValue(json({ reply: "Listo" }));
    const pageId = "pagina-1";
    const nodes = {
      a: node("a", pageId),
      b: { ...node("b", pageId), status: "success" as const },
      c: node("c", "pagina-2"),
    };
    dataStoreApi.setState({ tables: [ventas] });
    dagStoreApi.setState({ nodes });
    canvasStoreApi.setState({ currentPageId: pageId });
    render(<AIPanel onApplyPlan={vi.fn()} />);
    send("Hola");
    await screen.findByText("Listo");

    const expected = JSON.stringify({
      messages: [{ role: "user", content: "Hola" }],
      context: {
        tables: [{ name: "ventas", columns: [{ name: "estado", type: "VARCHAR" }, { name: "total", type: "DOUBLE" }] }],
        nodeCount: 3,
        existingNodes: buildAIGraphContextNodes(nodes, pageId).map((entry) => ({
          ref: entry.ref,
          type: entry.type,
          status: entry.status,
          summary: entry.summary,
          columns: entry.columns,
        })),
      },
    });
    const [url, init] = vi.mocked(apiFetch).mock.calls[0];
    expect(String(url)).toMatch(/\/ai\/chat$/);
    expect(init?.body).toBe(expected);
    const body = JSON.parse(String(init?.body));
    expect(body.context.existingNodes.map((entry: { ref: string }) => entry.ref)).toEqual(["from_ventas", "from_ventas_2"]);
  });

  it("adds kind, drawState and code for a code chart and the wide column list for its feeder", async () => {
    vi.mocked(apiFetch).mockResolvedValue(json({ reply: "Listo" }));
    const pageId = "pagina-1";
    const feeder: DAGNode = {
      id: "feeder",
      type: "sql",
      config: { query: "SELECT 1" } as DAGNode["config"],
      inputIds: [],
      result: {
        columns: Array.from({ length: 15 }, (_, i) => ({ name: `col${i}`, type: "INTEGER" })),
        rows: [],
      } as unknown as DAGNode["result"],
      status: "success",
      pageId,
    };
    const chart: DAGNode = {
      id: "chart",
      type: "chart",
      config: { variant: "code", customCode: "return Plot.plot({})" } as DAGNode["config"],
      inputIds: ["feeder"],
      result: null,
      status: "idle",
      pageId,
    };
    const nodes = { a: node("a", pageId), feeder, chart };
    const originalEdges = dagStoreApi.getState().edges;
    dataStoreApi.setState({ tables: [ventas] });
    dagStoreApi.setState({ nodes, edges: [{ id: "e1", fromNodeId: "feeder", toNodeId: "chart", toInputIndex: 0 }] });
    canvasStoreApi.setState({ currentPageId: pageId });
    try {
      render(<AIPanel onApplyPlan={vi.fn()} />);
      send("Hola");
      await screen.findByText("Listo");

      const body = JSON.parse(String(vi.mocked(apiFetch).mock.calls[0][1]?.body));
      const base = buildAIGraphContextNodes(nodes, pageId);
      const entries = body.context.existingNodes as Record<string, unknown>[];
      const at = (id: string) => base.findIndex((n) => n.nodeId === id);
      expect(entries[at("chart")]).toMatchObject({ kind: "code-chart", drawState: "pending", code: "return Plot.plot({})" });
      expect(entries[at("feeder")].columns).toEqual(Array.from({ length: 15 }, (_, i) => `col${i}`));
      expect(entries[at("a")]).toEqual({
        ref: base[at("a")].ref,
        type: "from",
        status: "idle",
        summary: base[at("a")].summary,
        columns: base[at("a")].columns,
      });
    } finally {
      dagStoreApi.setState({ edges: originalEdges });
    }
  });
});

// ---------------------------------------------------------------------------------------------------------
// The model in use, the notice without a model, «Configurar asistente» and the coded chat errors.

type SavedSettings = NonNullable<AISettingsView["saved"]>;

function settingsView(over: Partial<AISettingsView> = {}): AISettingsView {
  return { canEdit: true, source: "none", active: null, privateHostsAllowed: true, saved: null, ...over };
}

function savedSettings(over: Partial<SavedSettings> = {}): SavedSettings {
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

const savedOwnView = (model = "claude-b") =>
  settingsView({ source: "saved", active: { provider: "anthropic", model }, saved: savedSettings({ model }) });

const rowText = (model: string, provider: string) => t("ai.panel.modelRow", { model, provider: assistantProviderName(provider) });
/** The row for an account without its own model that uses the server's one (`source: "env"`). */
const serverRowText = (model: string, provider: string) =>
  t("ai.panel.modelRowServer", { model, provider: assistantProviderName(provider) });

describe("AIPanel model row", () => {
  it("shows the model and the provider as a button for an account that can connect its own model, described by the tooltip text", async () => {
    vi.mocked(fetchAISettings).mockResolvedValue(savedOwnView());
    render(<AIPanel onApplyPlan={vi.fn()} />);
    const button = await screen.findByRole("button", { name: rowText("claude-b", "anthropic") });
    expect(button).toHaveAttribute("type", "button");
    expect(button).toHaveAccessibleDescription(t("ai.panel.modelOpen"));
    // Under the header, above the chat area.
    const section = screen.getByRole("region", { name: t("ai.panel.title") });
    expect(section.children[1].contains(button)).toBe(true);
    expect(screen.queryByText(t("ai.panel.notConnected"))).toBeNull();
  });

  it("shows the server's compatible provider by its visible name", async () => {
    vi.mocked(fetchAISettings).mockResolvedValue(
      settingsView({ source: "env", active: { provider: "compatible", model: "llama-x" } }),
    );
    render(<AIPanel onApplyPlan={vi.fn()} />);
    expect(
      await screen.findByRole("button", {
        name: t("ai.panel.modelRowServer", { model: "llama-x", provider: t("ai.panel.providerCompatible") }),
      }),
    ).toBeInTheDocument();
  });

  it("says «del servidor» while the account uses the server's model, and not for its own model", async () => {
    vi.mocked(fetchAISettings).mockResolvedValue(
      settingsView({ source: "env", active: { provider: "anthropic", model: "claude-env" } }),
    );
    vi.mocked(testAIConnection).mockResolvedValueOnce({ ok: true, models: [{ id: "claude-own", label: "claude-own" }] });
    vi.mocked(saveAISettings).mockResolvedValueOnce(savedOwnView("claude-own"));
    render(<AIPanel onApplyPlan={vi.fn()} />);
    const serverRow = await screen.findByRole("button", { name: serverRowText("claude-env", "anthropic") });
    expect(serverRow).toHaveAccessibleDescription(t("ai.panel.modelOpen"));
    expect(screen.queryByRole("button", { name: rowText("claude-env", "anthropic") })).toBeNull();
    expect(screen.queryByText(t("ai.panel.notConnected"))).toBeNull();

    // Connecting its own model and key replaces the server's model in the row.
    fireEvent.click(serverRow);
    fireEvent.change(screen.getByLabelText(t("ai.settings.apiKey")), { target: { value: "sk-own" } });
    fireEvent.click(screen.getByRole("button", { name: t("ai.settings.test") }));
    await waitFor(() => expect(screen.getByLabelText(t("ai.settings.model"))).toHaveValue("claude-own"));
    fireEvent.click(screen.getByRole("button", { name: t("ai.settings.save") }));
    expect(await screen.findByRole("button", { name: rowText("claude-own", "anthropic") })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: serverRowText("claude-own", "anthropic") })).toBeNull();
    expect(vi.mocked(saveAISettings).mock.calls[0][0]).toEqual({ provider: "anthropic", model: "claude-own", apiKey: "sk-own" });
    expect(statusRegion()).toHaveTextContent(t("ai.settings.saved", { model: "claude-own" }));
  });

  it("names a saved compatible provider «Servidor compatible» in the row", async () => {
    vi.mocked(fetchAISettings).mockResolvedValue(
      settingsView({
        source: "saved",
        active: { provider: "compatible", model: "modelo-dos" },
        saved: savedSettings({ provider: "compatible", model: "modelo-dos", baseUrl: "https://example.test/v1" }),
      }),
    );
    render(<AIPanel onApplyPlan={vi.fn()} />);
    expect(
      await screen.findByRole("button", {
        name: t("ai.panel.modelRow", { model: "modelo-dos", provider: t("ai.panel.providerCompatible") }),
      }),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "modelo-dos · Servidor compatible" })).toBeInTheDocument();
  });

  it("is plain text with the read-only hint for visitor accounts", async () => {
    vi.mocked(fetchAISettings).mockResolvedValue(
      settingsView({ canEdit: false, source: "env", active: { provider: "openai", model: "gpt-x" } }),
    );
    render(<AIPanel onApplyPlan={vi.fn()} />);
    const text = await screen.findByText(serverRowText("gpt-x", "openai"));
    expect(text.closest("button")).toBeNull();
    expect(text.closest("p")).toHaveTextContent(t("ai.panel.modelReadOnly"));
    expect(screen.queryByRole("button", { name: serverRowText("gpt-x", "openai") })).toBeNull();
  });

  it("says it is loading until the settings arrive", () => {
    render(<AIPanel onApplyPlan={vi.fn()} />);
    expect(screen.getByText(t("ai.panel.modelLoading"))).toBeInTheDocument();
  });

  it("does not load the settings while the panel is hidden", () => {
    render(<AIPanel onApplyPlan={vi.fn()} open={false} />);
    expect(fetchAISettings).not.toHaveBeenCalled();
  });

  it("leaves the panel usable and shows no row text when the settings cannot be loaded", async () => {
    vi.mocked(fetchAISettings).mockRejectedValue(new Error("down"));
    vi.mocked(apiFetch).mockResolvedValue(json({ reply: "Listo" }));
    render(<AIPanel onApplyPlan={vi.fn()} />);
    await waitFor(() => expect(screen.queryByText(t("ai.panel.modelLoading"))).toBeNull());
    expect(screen.queryByText(t("ai.panel.modelNone"))).toBeNull();
    expect(screen.queryByRole("button", { name: t("ai.panel.configure") })).toBeNull();
    send("Hola");
    expect(await screen.findByText("Listo")).toBeInTheDocument();
  });

  it("shows «no model» and the notice with a configure button to an account that can connect its own model", async () => {
    vi.mocked(fetchAISettings).mockResolvedValue(settingsView());
    render(<AIPanel onApplyPlan={vi.fn()} />);
    expect(await screen.findByRole("button", { name: t("ai.panel.modelNone") })).toBeInTheDocument();
    expect(screen.getByText(t("ai.panel.notConnected"))).toBeInTheDocument();
    expect(screen.queryByText(t("ai.panel.notConnectedReadOnly"))).toBeNull();
    expect(prompt()).not.toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: t("ai.panel.configure") }));
    expect(screen.getByRole("dialog", { name: t("ai.settings.title") })).toBeInTheDocument();
  });

  it("shows the read-only notice to visitor accounts when nothing is connected", async () => {
    vi.mocked(fetchAISettings).mockResolvedValue(settingsView({ canEdit: false }));
    render(<AIPanel onApplyPlan={vi.fn()} />);
    expect(await screen.findByText(t("ai.panel.notConnectedReadOnly"))).toBeInTheDocument();
    expect(screen.queryByText(t("ai.panel.notConnected"))).toBeNull();
    expect(screen.queryByRole("button", { name: t("ai.panel.configure") })).toBeNull();
    expect(prompt()).not.toBeDisabled();
  });

  it("opens «Configurar asistente», and saving updates the row and announces it", async () => {
    vi.mocked(fetchAISettings).mockResolvedValue(savedOwnView());
    vi.mocked(saveAISettings).mockResolvedValueOnce(savedOwnView("claude-c"));
    render(<AIPanel onApplyPlan={vi.fn()} />);
    fireEvent.click(await screen.findByRole("button", { name: rowText("claude-b", "anthropic") }));
    expect(screen.getByRole("dialog", { name: t("ai.settings.title") })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: t("ai.settings.typeModel") }));
    fireEvent.change(screen.getByLabelText(t("ai.settings.model")), { target: { value: "claude-c" } });
    fireEvent.click(screen.getByRole("button", { name: t("ai.settings.save") }));

    const row = await screen.findByRole("button", { name: rowText("claude-c", "anthropic") });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(statusRegion()).toHaveTextContent(t("ai.settings.saved", { model: "claude-c" }));
    await waitFor(() => expect(row).toHaveFocus());
  });

  it("closes the dialog without saving", async () => {
    vi.mocked(fetchAISettings).mockResolvedValue(savedOwnView());
    render(<AIPanel onApplyPlan={vi.fn()} />);
    fireEvent.click(await screen.findByRole("button", { name: rowText("claude-b", "anthropic") }));
    fireEvent.click(screen.getByRole("button", { name: t("ai.settings.cancel") }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(saveAISettings).not.toHaveBeenCalled();
  });
});

describe("AIPanel coded chat errors", () => {
  const chatError = (code?: string) =>
    json({ statusCode: 500, error: "Internal Server Error", message: "raw provider text", ...(code ? { code } : {}) }, 500);

  it.each([
    ["accounts that can connect their own model", true, "ai.panel.errorAdminHint"],
    ["visitor accounts", false, "ai.panel.errorUserHint"],
  ] as const)("explains a known code with the hint for %s and reloads the settings", async (_who, canEdit, hintKey) => {
    vi.mocked(fetchAISettings).mockResolvedValue(savedOwnView());
    vi.mocked(fetchAISettings).mockResolvedValueOnce({ ...savedOwnView(), canEdit });
    vi.mocked(apiFetch).mockResolvedValue(chatError("ai_invalid_key"));
    render(<AIPanel onApplyPlan={vi.fn()} />);
    await waitFor(() => expect(screen.queryByText(t("ai.panel.modelLoading"))).toBeNull());
    send("Hola");
    const expected = t("ai.panel.errorWithHint", { message: t("ai.panel.errors.ai_invalid_key"), hint: t(hintKey) });
    expect(await screen.findByText(expected)).toBeInTheDocument();
    expect(screen.queryByText(t("ai.panel.unavailable"))).toBeNull();
    expect(screen.queryByText(/raw provider text|Internal Server Error/)).toBeNull();
    await waitFor(() => expect(fetchAISettings).toHaveBeenCalledTimes(2));
  });

  it("gives the coded message without any hint when the settings never loaded", async () => {
    vi.mocked(fetchAISettings).mockRejectedValue(new Error("boom"));
    vi.mocked(apiFetch).mockResolvedValue(chatError("ai_invalid_key"));
    render(<AIPanel onApplyPlan={vi.fn()} />);
    send("Hola");
    expect(await screen.findByText(t("ai.panel.errors.ai_invalid_key"))).toBeInTheDocument();
    expect(screen.queryByText(t("ai.panel.errorAdminHint"), { exact: false })).toBeNull();
    expect(screen.queryByText(t("ai.panel.errorUserHint"), { exact: false })).toBeNull();
  });

  it("uses the settings that loaded while the request ran for the hint", async () => {
    const view = deferred<AISettingsView>();
    vi.mocked(fetchAISettings).mockReturnValueOnce(view.promise);
    vi.mocked(fetchAISettings).mockResolvedValue(savedOwnView());
    const chat = deferred<Response>();
    vi.mocked(apiFetch).mockReturnValueOnce(chat.promise);
    render(<AIPanel onApplyPlan={vi.fn()} />);
    send("Hola");
    await act(async () => view.resolve(savedOwnView()));
    await act(async () => chat.resolve(chatError("ai_invalid_key")));
    const expected = t("ai.panel.errorWithHint", {
      message: t("ai.panel.errors.ai_invalid_key"),
      hint: t("ai.panel.errorAdminHint"),
    });
    expect(await screen.findByText(expected)).toBeInTheDocument();
  });

  it.each([
    ["without a code", undefined],
    ["with an unknown code", "something_new"],
  ])("keeps the existing message for a 500 %s", async (_case, code) => {
    vi.mocked(fetchAISettings).mockResolvedValue(savedOwnView());
    vi.mocked(apiFetch).mockResolvedValue(chatError(code));
    render(<AIPanel onApplyPlan={vi.fn()} />);
    await waitFor(() => expect(screen.queryByText(t("ai.panel.modelLoading"))).toBeNull());
    send("Hola");
    expect(await screen.findByText(t("ai.panel.unavailable"))).toBeInTheDocument();
    expect(fetchAISettings).toHaveBeenCalledTimes(1);
  });
});

// ---------------------------------------------------------------------------------------------------------
// The selected step and the drawing reports in the request.

describe("AIPanel, the selection and the drawing reports", () => {
  const pageId = "pagina-sel";

  function codeChart(id: string, customCode: string): DAGNode {
    return { id, type: "chart", config: { variant: "code", customCode } as DAGNode["config"], inputIds: [], result: null, status: "idle", pageId };
  }

  /** Gives the test the store's setSelectedNode, the way the canvas selects a step. */
  function Selector({ onReady }: { onReady: (select: (id: string | null) => void) => void }) {
    onReady(useUIStore((s) => s.setSelectedNode));
    return null;
  }

  let select!: (id: string | null) => void;
  const grab = (fn: (id: string | null) => void) => {
    select = fn;
  };

  beforeEach(() => {
    dagStoreApi.setState({ nodes: { a: codeChart("a", "return Plot.plot({ marks: [] }) // A"), b: codeChart("b", "return d3.create('svg').node() // B") } });
    canvasStoreApi.setState({ currentPageId: pageId });
  });
  afterEach(() => {
    act(() => select?.(null));
    forgetCodeChartReport("a");
    forgetCodeChartReport("b");
  });

  const lastBody = () => JSON.parse(String(vi.mocked(apiFetch).mock.calls.at(-1)?.[1]?.body));
  const entryOf = (body: { context: { existingNodes: Record<string, unknown>[] } }, id: string) =>
    body.context.existingNodes[buildAIGraphContextNodes(dagStoreApi.getState().nodes, pageId).findIndex((n) => n.nodeId === id)];

  it("does not re-render the panel when the selection changes, open or hidden", async () => {
    vi.mocked(apiFetch).mockResolvedValue(json({ reply: "Listo" }));
    const { rerender } = render(
      <>
        <Selector onReady={grab} />
        <AIPanel onApplyPlan={vi.fn(async () => [])} />
      </>,
    );
    send("Hola");
    await screen.findByText("Listo");
    for (const open of [true, false]) {
      rerender(
        <>
          <Selector onReady={grab} />
          <AIPanel onApplyPlan={vi.fn(async () => [])} open={open} />
        </>,
      );
      vi.mocked(useAssistantSettings).mockClear();
      act(() => select("a"));
      act(() => select("b"));
      act(() => select(null));
      expect(vi.mocked(useAssistantSettings)).not.toHaveBeenCalled();
    }
  });

  it("puts the code on the selected step, with the selection made while the panel was hidden", async () => {
    vi.mocked(apiFetch).mockResolvedValue(json({ reply: "Listo" }));
    const view = (open: boolean) => (
      <>
        <Selector onReady={grab} />
        <AIPanel onApplyPlan={vi.fn(async () => [])} open={open} />
      </>
    );
    const { rerender } = render(view(true));
    act(() => select("a"));
    send("Hola");
    await screen.findByText("Listo");
    expect(entryOf(lastBody(), "a")).toMatchObject({ code: "return Plot.plot({ marks: [] }) // A" });
    expect(entryOf(lastBody(), "b")).not.toHaveProperty("code");

    rerender(view(false));
    act(() => select("b"));
    rerender(view(true));
    send("Otra");
    await waitFor(() => expect(vi.mocked(apiFetch)).toHaveBeenCalledTimes(2));
    expect(entryOf(lastBody(), "b")).toMatchObject({ code: "return d3.create('svg').node() // B" });
    expect(entryOf(lastBody(), "a")).not.toHaveProperty("code");
  });

  it("sends the drawState of the real registry, with row values masked", async () => {
    vi.mocked(apiFetch).mockResolvedValue(json({ reply: "Listo" }));
    reportCodeChartState(
      "a",
      { phase: "error", error: { kind: "runtime", message: "Cannot read properties of undefined (reading 'María López')", line: 3 }, hasDrawing: false },
      "return Plot.plot({ marks: [] }) // A",
    );
    reportCodeChartState("b", { phase: "drawn", warnings: [] }, "return d3.create('svg').node() // B");
    render(
      <>
        <Selector onReady={grab} />
        <AIPanel onApplyPlan={vi.fn(async () => [])} />
      </>,
    );
    send("Hola");
    await screen.findByText("Listo");
    const body = lastBody();
    expect(entryOf(body, "a")).toMatchObject({
      kind: "code-chart",
      drawState: "error runtime: Cannot read properties of undefined (reading '…') (line 3)",
      code: "return Plot.plot({ marks: [] }) // A",
    });
    expect(entryOf(body, "b")).toMatchObject({ kind: "code-chart", drawState: "drawn" });
    expect(JSON.stringify(body)).not.toMatch(/María|López/);
  });

  it("sends at most 6,000 characters of code", async () => {
    vi.mocked(apiFetch).mockResolvedValue(json({ reply: "Listo" }));
    dagStoreApi.setState({ nodes: { a: codeChart("a", `${"q".repeat(99)}\n`.repeat(70)) } });
    render(<AIPanel onApplyPlan={vi.fn(async () => [])} />);
    send("Hola");
    await screen.findByText("Listo");
    const code = String(entryOf(lastBody(), "a").code);
    expect(code).toHaveLength(5930);
    expect(code.endsWith("\n// … cut: 1100 more characters")).toBe(true);
  });
});

describe("AIPanel and the current input of a code chart", () => {
  const pageId = "pagina-1";
  const feeder: DAGNode = {
    id: "feeder",
    type: "sql",
    config: { query: "SELECT 1" } as DAGNode["config"],
    inputIds: [],
    result: null,
    status: "success",
    pageId,
  };
  const chart: DAGNode = {
    id: "grafica-1",
    type: "chart",
    config: { variant: "code", customCode: "return Plot.plot({})" } as DAGNode["config"],
    inputIds: ["feeder"],
    result: null,
    status: "idle",
    pageId,
  };

  function withFedChart(run: () => Promise<void>) {
    return async () => {
      const originalEdges = dagStoreApi.getState().edges;
      const originalPages = canvasStoreApi.getState().pages;
      dataStoreApi.setState({ tables: [ventas] });
      // «Permitir» checks that the page of the request still exists.
      canvasStoreApi.setState({ pages: [...originalPages, { id: pageId, name: "Page 9", order: 9 }] });
      dagStoreApi.setState({
        nodes: { feeder, "grafica-1": chart },
        edges: [{ id: "e1", fromNodeId: "feeder", toNodeId: "grafica-1", toInputIndex: 0 }],
      });
      canvasStoreApi.setState({ currentPageId: pageId });
      try {
        await run();
      } finally {
        dagStoreApi.setState({ edges: originalEdges });
        canvasStoreApi.setState({ pages: originalPages });
      }
    };
  }

  it(
    "does not send inputNodeId in the payload",
    withFedChart(async () => {
      vi.mocked(apiFetch).mockResolvedValue(json({ reply: "Listo" }));
      render(<AIPanel onApplyPlan={vi.fn()} />);
      send("Hola");
      await screen.findByText("Listo");
      const body = String(vi.mocked(apiFetch).mock.calls[0][1]?.body);
      expect(body).not.toContain("inputNodeId");
    }),
  );

  it(
    "applies a replacement whose plan restates the chart's current input",
    withFedChart(async () => {
      const refs = buildAIGraphContextNodes({ feeder, "grafica-1": chart }, pageId);
      const feederRef = refs.find((n) => n.nodeId === "feeder")?.ref;
      const chartRef = refs.find((n) => n.nodeId === "grafica-1")?.ref;
      vi.mocked(apiFetch).mockResolvedValue(
        json({
          reply: "Listo",
          plan: {
            nodes: [{ id: "g", type: "chart", replaces: chartRef, config: { variant: "code", customCode: "return 2;" } }],
            edges: [{ from: feederRef, to: "grafica-1" }],
          },
        }),
      );
      const onApplyPlan = vi.fn().mockResolvedValue([]);
      render(<AIPanel onApplyPlan={onApplyPlan} />);
      send("Cambia el código");
      fireEvent.click(await screen.findByRole("button", { name: t("ai.panel.proposal.allow") }));
      await waitFor(() => expect(onApplyPlan).toHaveBeenCalledTimes(1));
      expect(onApplyPlan.mock.calls[0][0].nodes.map((n: { id: string; replaces?: string }) => [n.id, n.replaces])).toEqual([
        ["g", "grafica-1"],
      ]);
      expect(onApplyPlan.mock.calls[0][0].warnings).toEqual([]);
    }),
  );
});

// ---------------------------------------------------------------------------------------------------------
// Permission before acting: the card «Permitir» / «Rechazar».

/** Selects a step the way the canvas does (the store has no getState). */
let selectStep: (id: string | null) => void = () => {};
function StepSelector() {
  const setSelectedNode = useUIStore((s) => s.setSelectedNode);
  useLayoutEffect(() => {
    selectStep = setSelectedNode;
  }, [setSelectedNode]);
  return null;
}

describe("AIPanel asks before changing the analysis", () => {
  const PAGE = "pagina-permiso";
  const PAGE_2 = "pagina-permiso-2";
  const pageName = displayPageName("Page 1");
  const fuentePlan = { nodes: [{ id: "fuente", type: "from", config: { tableName: "ventas" } }], edges: [] };
  const fuenteItem = () => t("ai.panel.proposal.items.addSource", { kind: getNodeKindLabel("from"), table: "ventas" });
  const clientes: DataTable = { name: "clientes", rowCount: 3, columns: [{ name: "id", type: "INTEGER", nullable: false }] };

  let originalPages: ReturnType<typeof canvasStoreApi.getState>["pages"];
  let originalEdges: ReturnType<typeof dagStoreApi.getState>["edges"];
  beforeEach(() => {
    originalPages = canvasStoreApi.getState().pages;
    originalEdges = dagStoreApi.getState().edges;
    canvasStoreApi.setState({
      pages: [
        { id: PAGE, name: "Page 1", order: 0 },
        { id: PAGE_2, name: "Page 2", order: 1 },
      ],
      currentPageId: PAGE,
    });
    dataStoreApi.setState({ tables: [ventas, clientes] });
    dagStoreApi.setState({ nodes: {}, edges: [] });
  });
  afterEach(() => {
    act(() => selectStep?.(null));
    canvasStoreApi.setState({ pages: originalPages });
    dagStoreApi.setState({ edges: originalEdges });
  });

  const card = (count = 1) => screen.getByRole("group", { name: tp("ai.panel.proposal.heading", count) });
  const allowButton = () => screen.getByRole("button", { name: t("ai.panel.proposal.allow") });
  const rejectButton = () => screen.getByRole("button", { name: t("ai.panel.proposal.reject") });
  const bodyOf = (call: number) => JSON.parse(String(vi.mocked(apiFetch).mock.calls[call][1]?.body));
  const stepOn = (id: string, tableName: string, over: Partial<DAGNode> = {}): DAGNode => ({ ...node(id, PAGE, tableName), ...over });
  const refOf = (id: string) => buildAIGraphContextNodes(dagStoreApi.getState().nodes, PAGE).find((n) => n.nodeId === id)!.ref;

  async function propose(answer: unknown, props: PanelProps = {}) {
    vi.mocked(apiFetch).mockResolvedValueOnce(json(answer));
    const onApplyPlan = vi.fn<(plan: unknown) => Promise<string[]>>(async () => []);
    const view = render(
      <>
        <StepSelector />
        <AIPanel onApplyPlan={onApplyPlan} {...props} />
      </>,
    );
    send("Crea una fuente");
    await screen.findByRole("group", { name: /Si lo permites/ });
    return { onApplyPlan, ...view };
  }

  it("does not call onApplyPlan before «Permitir», and applies the same plan after it (7.3-1)", async () => {
    const { onApplyPlan } = await propose({ reply: "Agregué la fuente", plan: fuentePlan });
    expect(card()).toHaveTextContent(fuenteItem());
    expect(onApplyPlan).not.toHaveBeenCalled();
    // The model's words show, but only under the fixed line that says nothing changed yet.
    expect(screen.getByText("Agregué la fuente")).toBeInTheDocument();

    fireEvent.click(allowButton());
    await screen.findByText(tp("ai.panel.proposal.allowed", 1));
    expect(onApplyPlan).toHaveBeenCalledTimes(1);
    expect(onApplyPlan.mock.calls[0][0]).toMatchObject({ nodes: [{ id: "fuente", type: "from", config: { tableName: "ventas" } }] });
    expect(screen.getByText(/Agregué la fuente/)).toBeInTheDocument();
    expect(screen.queryByRole("group", { name: /Si lo permites/ })).toBeNull();
    expect(screen.queryByRole("button", { name: t("ai.panel.proposal.allow") })).toBeNull();
    // Allowed: as before, the reply and the notes, with no fixed line.
    const bubble = screen.getByText(tp("ai.panel.proposal.allowed", 1)).closest(".chat-bubble-ai")!;
    expect(bubble.textContent).not.toContain(t("ai.panel.proposal.notYet"));
    expect(bubble.textContent).not.toContain(t("ai.panel.proposal.wasProposed"));
  });

  it("puts a fixed line before the assistant's words while it waits and after it is rejected (M2)", async () => {
    await propose({ reply: "Agregué la fuente", plan: fuentePlan });
    const bubble = () => screen.getByText("Agregué la fuente").closest(".chat-bubble-ai")!;
    let text = bubble().textContent ?? "";
    expect(text.indexOf(t("ai.panel.proposal.notYet"))).toBeGreaterThan(-1);
    expect(text.indexOf(t("ai.panel.proposal.notYet"))).toBeLessThan(text.indexOf("Agregué la fuente"));
    expect(text.indexOf("Agregué la fuente")).toBeLessThan(text.indexOf(tp("ai.panel.proposal.heading", 1)));
    expect(text.indexOf(tp("ai.panel.proposal.heading", 1))).toBeLessThan(text.indexOf(t("ai.panel.proposal.allow")));

    fireEvent.click(rejectButton());
    text = bubble().textContent ?? "";
    expect(text).not.toContain(t("ai.panel.proposal.notYet"));
    expect(text.indexOf(t("ai.panel.proposal.wasProposed"))).toBe(0 + t("ai.panel.assistantSaid").length + 1);
    expect(text.indexOf(t("ai.panel.proposal.wasProposed"))).toBeLessThan(text.indexOf("Agregué la fuente"));
    expect(text.indexOf("Agregué la fuente")).toBeLessThan(text.indexOf(tp("ai.panel.proposal.rejected", 1)));
  });

  it("says «esto fue lo que propuse» before the words of a proposal dismissed by another message (M2)", async () => {
    await propose({ reply: "Agregué la fuente", plan: fuentePlan });
    vi.mocked(apiFetch).mockResolvedValueOnce(json({ reply: "Otra respuesta" }));
    send("Otra cosa");
    const text = screen.getByText("Agregué la fuente").closest(".chat-bubble-ai")!.textContent ?? "";
    expect(text.indexOf(t("ai.panel.proposal.wasProposed"))).toBeLessThan(text.indexOf("Agregué la fuente"));
    expect(text.indexOf("Agregué la fuente")).toBeLessThan(text.indexOf(tp("ai.panel.proposal.dismissed", 1)));
    await screen.findByText("Otra respuesta");
  });

  it("does not show the model's words of a trimmed plan while it waits (M2)", async () => {
    const plan = { nodes: [{ id: "fuente", type: "from", config: { tableName: "ventas" } }, { id: "p", type: "pivot", config: {} }], edges: [] };
    await propose({ reply: "Agregué la fuente y un pivote", plan });
    expect(screen.queryByText(/pivote/)).toBeNull();
    expect(screen.getByText(t("ai.panel.proposal.notYet"))).toBeInTheDocument();
  });

  it("never applies a rejected proposal (7.3-2)", async () => {
    const { onApplyPlan } = await propose({ reply: "Agregué la fuente", plan: fuentePlan });
    fireEvent.click(rejectButton());
    expect(screen.getByText(tp("ai.panel.proposal.rejected", 1))).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: t("ai.panel.proposal.allow") })).toBeNull();
    expect(screen.queryByRole("button", { name: t("ai.panel.proposal.reject") })).toBeNull();
    vi.mocked(apiFetch).mockResolvedValueOnce(json({ reply: "Entendido" }));
    send("Mejor no");
    await screen.findByText("Entendido");
    expect(onApplyPlan).not.toHaveBeenCalled();
  });

  it("dismisses a waiting proposal when another message is sent, and never shows two (7.3-3)", async () => {
    const { onApplyPlan } = await propose({ reply: "Agregué la fuente", plan: fuentePlan });
    vi.mocked(apiFetch).mockResolvedValueOnce(json({ reply: "Agregué otra", plan: fuentePlan }));
    send("Otra cosa");
    expect(screen.getByText(tp("ai.panel.proposal.dismissed", 1))).toBeInTheDocument();
    await waitFor(() => expect(screen.getAllByRole("group", { name: /Si lo permites/ })).toHaveLength(1));
    expect(screen.getAllByRole("button", { name: t("ai.panel.proposal.allow") })).toHaveLength(1);
    expect(onApplyPlan).not.toHaveBeenCalled();
  });

  it("never sends a reply that claims changes that were not made (7.3-4)", async () => {
    await propose({ reply: "Agregué la fuente", plan: fuentePlan });
    fireEvent.click(rejectButton());
    vi.mocked(apiFetch).mockResolvedValueOnce(json({ reply: "Agregué la fuente", plan: fuentePlan }));
    send("Mejor no");
    await waitFor(() => expect(screen.getAllByRole("group", { name: /Si lo permites/ })).toHaveLength(1));
    const second = bodyOf(1).messages;
    expect(second[1]).toEqual({ role: "assistant", content: t("ai.panel.proposal.history.rejected", { changes: fuenteItem() }) });

    vi.mocked(apiFetch).mockResolvedValueOnce(json({ reply: "Listo" }));
    send("Y ahora otra");
    await screen.findByText("Listo");
    const third = bodyOf(2).messages;
    expect(third[3]).toEqual({ role: "assistant", content: t("ai.panel.proposal.history.dismissed", { changes: fuenteItem() }) });
    for (const message of third) expect(Object.keys(message)).toEqual(["role", "content"]);
    expect(JSON.stringify(third)).not.toMatch(/Agregué/);
  });

  it("shows the code of a JavaScript step and the plain warning (7.3-5)", async () => {
    await propose({ reply: "Agregué el paso", plan: { nodes: [{ id: "js", type: "javascript", config: { code: "return input;" } }], edges: [] } });
    const summary = screen.getByText(t("ai.panel.proposal.codeLabel", { step: getNodeKindLabel("javascript") }));
    const details = summary.closest("details")!;
    expect(summary.tagName).toBe("SUMMARY");
    expect(details).not.toHaveAttribute("open");
    const box = details.querySelector("pre")!;
    expect(box).toHaveTextContent("return input;");
    expect(box).toHaveAttribute("tabindex", "0");
    expect(box).not.toHaveAttribute("role", "region");
    // The warning is always in view: next to the step's line, outside the closed «details».
    const warning = screen.getByText(t("ai.panel.proposal.runsInBrowser"));
    expect(card()).toContainElement(warning);
    expect(details).not.toContainElement(warning);
    expect(warning.closest("details")).toBeNull();
    expect(t("ai.panel.proposal.runsInBrowser")).not.toMatch(/página/);
  });

  it("brings every code box closed, opens to the whole code as text, and has no code region (M1)", async () => {
    const sql = "SELECT '<b>x</b>' AS a\nFROM ventas";
    await propose({
      reply: "Agregué dos pasos",
      plan: { nodes: [{ id: "s", type: "sql", config: { query: sql } }, { id: "js", type: "javascript", config: { code: "return input;" } }], edges: [] },
    });
    const all = Array.from(card(2).querySelectorAll("details"));
    expect(all).toHaveLength(2);
    for (const d of all) expect(d.open).toBe(false);
    expect(screen.queryByRole("region", { name: /código/i })).toBeNull();
    const summary = screen.getByText(t("ai.panel.proposal.codeLabel", { step: getNodeKindLabel("sql") }));
    fireEvent.click(summary);
    const details = summary.closest("details")!;
    expect(details.open).toBe(true);
    const pre = details.querySelector("pre")!;
    expect(pre.textContent).toBe(sql);
    expect(pre.querySelector("b")).toBeNull();
    expect(all[1].open).toBe(false);
  });

  it("draws an answer without changes exactly as before (7.3-6)", async () => {
    vi.mocked(apiFetch).mockResolvedValueOnce(json({ reply: "Listo" }));
    const onStatusChange = vi.fn<(status: AIAssistantStatus) => void>();
    render(<AIPanel onApplyPlan={vi.fn()} onStatusChange={onStatusChange} />);
    send("Hola");
    const bubble = (await screen.findByText("Listo")).closest(".chat-bubble-ai")!;
    expect(bubble.outerHTML).toBe(
      `<div class="chat-bubble-ai whitespace-pre-wrap break-words"><span class="sr-only">${t("ai.panel.assistantSaid")} </span>Listo</div>`,
    );
    expect(screen.queryByRole("group")).toBeNull();
    expect(screen.queryByRole("button", { name: t("ai.panel.proposal.allow") })).toBeNull();
    expect(onStatusChange).toHaveBeenLastCalledWith("idle");
  });

  // React updates the outcome between two discrete clicks, so the second one already sees it is no longer waiting;
  // `decidingRef` in the panel is only a second guard and this test does not exercise it on its own.
  it("applies once on a double click (7.3-7)", async () => {
    const { onApplyPlan } = await propose({ reply: "Agregué la fuente", plan: fuentePlan });
    const button = allowButton();
    fireEvent.click(button);
    fireEvent.click(button);
    await screen.findByText(tp("ai.panel.proposal.allowed", 1));
    expect(onApplyPlan).toHaveBeenCalledTimes(1);
  });

  describe("the canvas changed before «Permitir» (7.3-8)", () => {
    const outdated = (reason: string) => tp("ai.panel.proposal.outdated", 1, { reason });

    it("does not apply when the step to connect to is gone", async () => {
      dagStoreApi.setState({ nodes: { "ventas-id": stepOn("ventas-id", "ventas") } });
      const plan = { nodes: [{ id: "g", type: "group", config: {} }], edges: [{ from: refOf("ventas-id"), to: "g" }] };
      const { onApplyPlan } = await propose({ reply: "Agrupé", plan });
      act(() => dagStoreApi.setState({ nodes: {} }));
      fireEvent.click(allowButton());
      expect(screen.getByText(outdated(t("ai.panel.proposal.reasons.stepGone", { step: "ventas" })))).toBeInTheDocument();
      expect(onApplyPlan).not.toHaveBeenCalled();
      expect(screen.queryByRole("button", { name: t("ai.panel.proposal.allow") })).toBeNull();
    });

    function codeChartSetup() {
      const chart: DAGNode = {
        id: "grafica-1",
        type: "chart",
        config: { variant: "code", customCode: "return 1;", title: "Ventas por mes" } as DAGNode["config"],
        inputIds: [],
        result: null,
        status: "idle",
        pageId: PAGE,
      };
      dagStoreApi.setState({ nodes: { "grafica-1": chart } });
      return {
        chart,
        plan: { nodes: [{ id: "r", type: "chart", replaces: refOf("grafica-1"), config: { variant: "code", customCode: "return 2;" } }], edges: [] },
      };
    }

    it("does not apply when the chart to change is gone", async () => {
      const { plan } = codeChartSetup();
      const { onApplyPlan } = await propose({ reply: "Cambié el código", plan });
      expect(card()).toHaveTextContent(t("ai.panel.proposal.items.changeChartCode", { chart: "Ventas por mes" }));
      act(() => dagStoreApi.setState({ nodes: {} }));
      fireEvent.click(allowButton());
      expect(screen.getByText(outdated(t("ai.panel.proposal.reasons.chartGone", { chart: "Ventas por mes" })))).toBeInTheDocument();
      expect(onApplyPlan).not.toHaveBeenCalled();
    });

    it("does not apply when the chart's code changed meanwhile", async () => {
      const { plan, chart } = codeChartSetup();
      const { onApplyPlan } = await propose({ reply: "Cambié el código", plan });
      act(() =>
        dagStoreApi.setState({ nodes: { "grafica-1": { ...chart, config: { ...chart.config, customCode: "return 9;" } as DAGNode["config"] } } }),
      );
      fireEvent.click(allowButton());
      expect(screen.getByText(outdated(t("ai.panel.proposal.reasons.chartEdited", { chart: "Ventas por mes" })))).toBeInTheDocument();
      expect(onApplyPlan).not.toHaveBeenCalled();
    });

    it("does not apply when the table is gone", async () => {
      const { onApplyPlan } = await propose({ reply: "Agregué la fuente", plan: fuentePlan });
      act(() => dataStoreApi.setState({ tables: [clientes] }));
      fireEvent.click(allowButton());
      expect(screen.getByText(outdated(t("ai.panel.proposal.reasons.tableGone", { table: "ventas" })))).toBeInTheDocument();
      expect(onApplyPlan).not.toHaveBeenCalled();
    });
  });

  describe("the canvas changed in a way one click fixes (7.3-9)", () => {
    it("asks to go back to the page, keeps the buttons and applies there", async () => {
      const { onApplyPlan } = await propose({ reply: "Agregué la fuente", plan: fuentePlan });
      act(() => canvasStoreApi.setState({ currentPageId: PAGE_2 }));
      act(() => allowButton().focus());
      fireEvent.click(allowButton());
      expect(screen.getByText(t("ai.panel.proposal.hints.pageChanged", { page: pageName }))).toBeInTheDocument();
      expect(allowButton()).toHaveFocus();
      expect(rejectButton()).toBeInTheDocument();
      expect(onApplyPlan).not.toHaveBeenCalled();

      act(() => canvasStoreApi.setState({ currentPageId: PAGE }));
      fireEvent.click(allowButton());
      await screen.findByText(tp("ai.panel.proposal.allowed", 1));
      expect(onApplyPlan).toHaveBeenCalledTimes(1);
    });

    it("keeps the page of the request when the page changes while the answer is on its way", async () => {
      dagStoreApi.setState({ nodes: { "ventas-id": stepOn("ventas-id", "ventas") } });
      const plan = { nodes: [{ id: "g", type: "group", config: {} }], edges: [{ from: refOf("ventas-id"), to: "g" }] };
      const pending = pendingFetch();
      const onApplyPlan = vi.fn(async () => [] as string[]);
      render(<AIPanel onApplyPlan={onApplyPlan} />);
      send("Agrupa");
      act(() => canvasStoreApi.setState({ currentPageId: PAGE_2 }));
      await act(async () => pending.resolve(json({ reply: "Agrupé", plan })));
      expect(card()).toHaveTextContent(
        t("ai.panel.proposal.items.addStepConnected", {
          kind: getNodeKindLabel("group"),
          sources: t("ai.panel.proposal.sourceExisting", { name: "ventas" }),
        }),
      );
      fireEvent.click(allowButton());
      expect(screen.getByText(t("ai.panel.proposal.hints.pageChanged", { page: pageName }))).toBeInTheDocument();
      expect(onApplyPlan).not.toHaveBeenCalled();
    });

    it("asks to select the source the card named", async () => {
      dagStoreApi.setState({
        nodes: { "ventas-id": stepOn("ventas-id", "ventas"), "clientes-id": stepOn("clientes-id", "clientes") },
      });
      vi.mocked(apiFetch).mockResolvedValueOnce(json({ reply: "Agrupé", plan: { nodes: [{ id: "g", type: "group", config: {} }], edges: [] } }));
      const onApplyPlan = vi.fn(async () => [] as string[]);
      render(
        <>
          <StepSelector />
          <AIPanel onApplyPlan={onApplyPlan} />
        </>,
      );
      act(() => selectStep("ventas-id"));
      send("Agrupa");
      await screen.findByRole("group", { name: /Si lo permites/ });
      expect(card()).toHaveTextContent(t("ai.panel.proposal.sourceExisting", { name: "ventas" }));

      act(() => selectStep("clientes-id"));
      fireEvent.click(allowButton());
      expect(screen.getByText(t("ai.panel.proposal.hints.selectSource", { step: "ventas", now: "clientes" }))).toBeInTheDocument();
      expect(onApplyPlan).not.toHaveBeenCalled();

      act(() => selectStep("ventas-id"));
      fireEvent.click(allowButton());
      await screen.findByText(tp("ai.panel.proposal.allowed", 1));
      expect(onApplyPlan).toHaveBeenCalledTimes(1);
    });
  });

  it("says when applying failed, and tells the model in the next request (7.3-10)", async () => {
    vi.mocked(apiFetch).mockResolvedValueOnce(json({ reply: "Agregué la fuente", plan: fuentePlan }));
    const error = new Error("No se pudo crear el paso.");
    render(<AIPanel onApplyPlan={vi.fn(async () => Promise.reject(error))} />);
    send("Crea una fuente");
    fireEvent.click(await screen.findByRole("button", { name: t("ai.panel.proposal.allow") }));
    const human = humanizeError(error);
    const detail = human.detail ? `${human.title} ${human.detail}` : human.title;
    const undo = formatCombo(["Mod", "Z"], isMacPlatform());
    expect(await screen.findByText(tp("ai.panel.proposal.failed", 1, { detail, undo }))).toBeInTheDocument();
    expect(screen.queryByText(/Agregué/)).toBeNull();

    vi.mocked(apiFetch).mockResolvedValueOnce(json({ reply: "Lo siento" }));
    send("¿Qué pasó?");
    await screen.findByText("Lo siento");
    expect(bodyOf(1).messages[1]).toEqual({
      role: "assistant",
      content: t("ai.panel.proposal.history.failed", { changes: fuenteItem(), detail }),
    });
  });

  it.each([
    ["minimized", { minimized: true }],
    ["hidden", { open: false }],
  ] as const)("waits for permission while %s, and says so (7.3-11)", async (_view, hiddenProps) => {
    const pending = pendingFetch();
    const onApplyPlan = vi.fn(async () => [] as string[]);
    const onStatusChange = vi.fn<(status: AIAssistantStatus) => void>();
    const { rerender } = render(<AIPanel onApplyPlan={onApplyPlan} onStatusChange={onStatusChange} />);
    send("Crea una fuente");
    rerender(<AIPanel onApplyPlan={onApplyPlan} onStatusChange={onStatusChange} {...hiddenProps} />);
    await act(async () => pending.resolve(json({ reply: "Agregué la fuente", plan: fuentePlan })));
    expect(onApplyPlan).not.toHaveBeenCalled();
    expect(onStatusChange).toHaveBeenLastCalledWith("waiting");
    expect(statusRegion()).toHaveTextContent(t("ai.panel.proposal.arrivedHidden"));
    if ("minimized" in hiddenProps) {
      expect(screen.getByRole("button", { name: restoreName })).toHaveTextContent(t("ai.panel.waiting"));
    }
    rerender(<AIPanel onApplyPlan={onApplyPlan} onStatusChange={onStatusChange} />);
    expect(card()).toHaveTextContent(fuenteItem());
    expect(onStatusChange).toHaveBeenLastCalledWith("waiting");
  });

  it("announces a proposal that arrives with the panel open", async () => {
    await propose({ reply: "Agregué la fuente", plan: fuentePlan });
    expect(statusRegion()).toHaveTextContent(t("ai.panel.proposal.arrived"));
  });

  it("shows the notes that onApplyPlan returns under the reply after «Permitir» (L5)", async () => {
    vi.mocked(apiFetch).mockResolvedValueOnce(json({ reply: "Agregué la fuente", plan: fuentePlan }));
    render(<AIPanel onApplyPlan={vi.fn(async () => ["Nota del orquestador."])} />);
    send("Crea una fuente");
    fireEvent.click(await screen.findByRole("button", { name: t("ai.panel.proposal.allow") }));
    await screen.findByText(tp("ai.panel.proposal.allowed", 1));
    const bubble = screen.getByText(tp("ai.panel.proposal.allowed", 1)).closest(".chat-bubble-ai")!;
    expect(bubble.textContent).toContain(`Agregué la fuente\n\n${t("ai.panel.notes")}\n- Nota del orquestador.`);
  });

  it("announces the applied changes and marks the answer unread when the panel was hidden while applying", async () => {
    vi.mocked(apiFetch).mockResolvedValueOnce(json({ reply: "Agregué la fuente", plan: fuentePlan }));
    const applying = deferred<string[]>();
    const onApplyPlan = vi.fn(() => applying.promise);
    const onStatusChange = vi.fn<(status: AIAssistantStatus) => void>();
    const { rerender } = render(<AIPanel onApplyPlan={onApplyPlan} onStatusChange={onStatusChange} />);
    send("Crea una fuente");
    fireEvent.click(await screen.findByRole("button", { name: t("ai.panel.proposal.allow") }));
    rerender(<AIPanel onApplyPlan={onApplyPlan} onStatusChange={onStatusChange} open={false} />);
    await act(async () => applying.resolve([]));
    expect(statusRegion()).toHaveTextContent(t("ai.panel.proposal.allowedHidden"));
    expect(onStatusChange).toHaveBeenLastCalledWith("unread");
  });

  it("is working while it applies and blocks sending, then idle (7.3-12)", async () => {
    vi.mocked(apiFetch).mockResolvedValueOnce(json({ reply: "Agregué la fuente", plan: fuentePlan }));
    const applying = deferred<string[]>();
    const onStatusChange = vi.fn<(status: AIAssistantStatus) => void>();
    render(<AIPanel onApplyPlan={vi.fn(() => applying.promise)} onStatusChange={onStatusChange} />);
    send("Crea una fuente");
    fireEvent.click(await screen.findByRole("button", { name: t("ai.panel.proposal.allow") }));
    expect(screen.getByText(tp("ai.panel.proposal.applying", 1))).toBeInTheDocument();
    expect(onStatusChange).toHaveBeenLastCalledWith("working");
    fireEvent.change(prompt(), { target: { value: "Otra" } });
    expect(screen.getByRole("button", { name: t("ai.panel.send") })).toBeDisabled();
    fireEvent.keyDown(prompt(), { key: "Enter" });
    expect(apiFetch).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(t("ai.panel.thinking"))).toBeNull();

    await act(async () => applying.resolve([]));
    expect(screen.getByText(tp("ai.panel.proposal.allowed", 1))).toBeInTheDocument();
    expect(onStatusChange).toHaveBeenLastCalledWith("idle");
    expect(screen.getByRole("button", { name: t("ai.panel.send") })).toBeEnabled();
  });

  describe("focus (7.3-13)", () => {
    it("goes to the prompt after «Permitir»", async () => {
      await propose({ reply: "Agregué la fuente", plan: fuentePlan });
      act(() => allowButton().focus());
      fireEvent.click(allowButton());
      await screen.findByText(tp("ai.panel.proposal.allowed", 1));
      expect(prompt()).toHaveFocus();
    });

    it("goes to the prompt after «Rechazar»", async () => {
      await propose({ reply: "Agregué la fuente", plan: fuentePlan });
      act(() => rejectButton().focus());
      fireEvent.click(rejectButton());
      expect(prompt()).toHaveFocus();
    });

    it("is not taken from outside the panel when the proposal arrives", async () => {
      const pending = pendingFetch();
      render(
        <>
          <button type="button">Fuera</button>
          <AIPanel onApplyPlan={vi.fn()} />
        </>,
      );
      send("Crea una fuente");
      const outside = screen.getByRole("button", { name: "Fuera" });
      act(() => outside.focus());
      await act(async () => pending.resolve(json({ reply: "Agregué la fuente", plan: fuentePlan })));
      expect(card()).toBeInTheDocument();
      expect(outside).toHaveFocus();
    });
  });

  describe("keyboard (7.3-14)", () => {
    const sqlPlan = { nodes: [{ id: "s", type: "sql", config: { query: "SELECT * FROM ventas" } }], edges: [] };

    it("reaches the code summary, «Permitir» and «Rechazar» in order, and Enter on «Rechazar» rejects", async () => {
      const user = userEvent.setup();
      const { onApplyPlan } = await propose({ reply: "Agregué la consulta", plan: sqlPlan });
      const summary = screen.getByText(t("ai.panel.proposal.codeLabel", { step: getNodeKindLabel("sql") }));
      fireEvent.click(summary);
      // Open: the code box is focusable (to scroll it) and «Permitir» comes next.
      const box = summary.closest("details")!.querySelector("pre")!;
      expect(box).toHaveAttribute("tabindex", "0");
      act(() => box.focus());
      await user.tab();
      expect(allowButton()).toHaveFocus();
      await user.tab();
      expect(rejectButton()).toHaveFocus();
      await user.keyboard("{Enter}");
      expect(screen.getByText(tp("ai.panel.proposal.rejected", 1))).toBeInTheDocument();
      expect(onApplyPlan).not.toHaveBeenCalled();
      expect(prompt()).toHaveFocus();
      expect(apiFetch).toHaveBeenCalledTimes(1);
    });

    it("Space on «Permitir» allows", async () => {
      const user = userEvent.setup();
      const { onApplyPlan } = await propose({ reply: "Agregué la consulta", plan: sqlPlan });
      act(() => allowButton().focus());
      await user.keyboard(" ");
      await screen.findByText(tp("ai.panel.proposal.allowed", 1));
      expect(onApplyPlan).toHaveBeenCalledTimes(1);
    });

    it("does not send a draft with a held Enter", () => {
      render(<AIPanel onApplyPlan={vi.fn()} />);
      fireEvent.change(prompt(), { target: { value: "Borrador" } });
      fireEvent.keyDown(prompt(), { key: "Enter", repeat: true });
      expect(apiFetch).not.toHaveBeenCalled();
      expect(prompt()).toHaveValue("Borrador");
    });
  });

  it("drops a waiting proposal with a new conversation (7.3-15)", async () => {
    const { onApplyPlan } = await propose({ reply: "Agregué la fuente", plan: fuentePlan });
    fireEvent.click(screen.getByRole("button", { name: t("ai.panel.newConversation") }));
    fireEvent.click(screen.getByRole("button", { name: t("ai.panel.newConversationConfirm") }));
    expect(screen.queryByRole("group", { name: /Si lo permites/ })).toBeNull();
    expect(screen.queryByRole("button", { name: t("ai.panel.proposal.allow") })).toBeNull();
    expect(onApplyPlan).not.toHaveBeenCalled();
  });

  it("does not show a reply whose steps were all dropped (7.3-16)", async () => {
    vi.mocked(apiFetch).mockResolvedValueOnce(json({ reply: "Agregué un pivote", plan: { nodes: [{ id: "p", type: "pivot", config: {} }], edges: [] } }));
    const onApplyPlan = vi.fn(async () => [] as string[]);
    render(<AIPanel onApplyPlan={onApplyPlan} />);
    send("Haz un pivote");
    await screen.findByText(new RegExp(t("ai.plan.summaryNone")));
    expect(screen.queryByText(/Agregué un pivote/)).toBeNull();
    expect(screen.queryByRole("group")).toBeNull();
    expect(onApplyPlan).not.toHaveBeenCalled();
  });

  it("starts with a true summary when part of the plan was dropped (7.3-16)", async () => {
    const plan = { nodes: [{ id: "fuente", type: "from", config: { tableName: "ventas" } }, { id: "p", type: "pivot", config: {} }], edges: [] };
    await propose({ reply: "Agregué la fuente y un pivote", plan });
    fireEvent.click(allowButton());
    await screen.findByText(tp("ai.panel.proposal.allowed", 1));
    const bubble = screen.getByText(tp("ai.panel.proposal.allowed", 1)).closest(".chat-bubble-ai")!;
    expect(bubble.textContent).toContain(`${tp("ai.plan.summaryCreated", 1)}\n\n${t("ai.panel.notes")}\n- ${t("ai.plan.unsupportedStep")}`);
    expect(bubble.textContent).not.toMatch(/pivote/);
  });
});
