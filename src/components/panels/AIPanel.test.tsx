import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Profiler, useState, type ComponentProps } from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import AIPanel, { type AIAssistantStatus } from "./AIPanel";
import { apiFetch } from "@/lib/session";
import { t } from "@/i18n";
import { buildAIGraphContextNodes } from "@/lib/aiGraph";
import { dagStoreApi } from "@/stores/dagStore";
import { dataStoreApi } from "@/stores/dataStore";
import { canvasStoreApi } from "@/stores/canvasStore";
import type { DAGNode } from "@/engine/types";
import type { DataTable } from "@/types/data";

vi.mock("@/lib/session", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/session")>()),
  apiFetch: vi.fn(),
}));

// Braces: a function returned from beforeEach runs as its teardown, and the reset returns the mock itself.
beforeEach(() => {
  vi.mocked(apiFetch).mockReset();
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
    expect(restore).toHaveAccessibleName(expect.stringContaining(t("ai.panel.thinking")));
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
    expect(onApplyPlan).toHaveBeenCalledTimes(1);
    expect(statusRegion()).toHaveTextContent(t("ai.panel.answerArrived"));
    const statuses = onStatusChange.mock.calls.map(([status]) => status);
    expect(statuses.indexOf("working")).toBeGreaterThan(-1);
    expect(statuses.lastIndexOf("unread")).toBeGreaterThan(statuses.indexOf("working"));
    expect(statuses.at(-1)).toBe("unread");

    rerender(<AIPanel onApplyPlan={onApplyPlan} onStatusChange={onStatusChange} />);
    expect(screen.getByText(/Agregué la fuente/)).toBeInTheDocument();
    expect(onStatusChange).toHaveBeenLastCalledWith("idle");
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
});
