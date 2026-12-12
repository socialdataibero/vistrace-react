import { afterEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import HelpCenter, { HelpButton } from "./HelpCenter";
import ShortcutsModal from "@/components/ui/ShortcutsModal";
import { closeHelp, openHelp } from "@/lib/helpState";
import { t } from "@/i18n";
import { SHORTCUT_GROUPS } from "@/lib/shortcutsCatalog";

afterEach(() => {
  act(() => closeHelp());
  vi.restoreAllMocks();
});

const tabName = (id: "primeros-pasos" | "tipos-de-paso" | "atajos" | "preguntas") => t(`help.dialog.tabs.${id}`);

function renderCenter() {
  return render(
    <>
      <HelpButton />
      <HelpCenter enableWelcome={false} />
    </>,
  );
}

describe("help dialog", () => {
  it("opens from the Ayuda button as a labelled dialog and focuses the selected tab", () => {
    renderCenter();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: t("help.button.label") }));
    const dialog = screen.getByRole("dialog", { name: t("help.dialog.title") });
    expect(dialog).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: tabName("primeros-pasos") })).toHaveFocus();
    expect(screen.getByRole("tab", { name: tabName("primeros-pasos") })).toHaveAttribute("aria-selected", "true");
  });

  it("shows the six getting-started steps in an ordered list", () => {
    renderCenter();
    act(() => openHelp());
    const panel = screen.getByRole("tabpanel", { name: tabName("primeros-pasos") });
    expect(within(panel).getAllByRole("listitem")).toHaveLength(6);
    expect(within(panel).getByRole("heading", { name: t("help.gettingStarted.steps.source.title") })).toBeInTheDocument();
  });

  // Tailwind v4 space-y puts the gap as margin-block-end of each child but the last: a list that resets its
  // bottom margin (m-0, my-0, mb-0) leaves the next block glued to it.
  const KEEPS_GAP_BELOW = (list: HTMLElement) => expect(list.className).not.toMatch(/(?:^|\s)(?:m|my|mb)-0(?:\s|$)/);

  it("leaves the parent gap between the last getting-started step and the tip", () => {
    renderCenter();
    act(() => openHelp());
    const panel = screen.getByRole("tabpanel", { name: tabName("primeros-pasos") });
    const list = within(panel).getAllByRole("list")[0];
    expect(list.nextElementSibling).toHaveTextContent(t("help.gettingStarted.tip", { undo: "Ctrl+Z" }).slice(0, 20));
    expect(list.parentElement).toHaveClass("space-y-4");
    KEEPS_GAP_BELOW(list);
  });

  it("leaves the parent gap between the step types and «Para ordenar tu trabajo»", () => {
    renderCenter();
    act(() => openHelp("tipos-de-paso"));
    const panel = screen.getByRole("tabpanel", { name: tabName("tipos-de-paso") });
    const list = within(panel).getAllByRole("list")[0];
    expect(list.nextElementSibling).toHaveTextContent(t("help.stepTypes.moreHeading"));
    expect(list.parentElement).toHaveClass("space-y-5");
    KEEPS_GAP_BELOW(list);
  });

  it("follows the tabs pattern: roving tabindex and Arrow/Home/End keys", () => {
    renderCenter();
    act(() => openHelp());
    const first = screen.getByRole("tab", { name: tabName("primeros-pasos") });
    expect(screen.getAllByRole("tab")).toHaveLength(4);
    expect(screen.getByRole("tablist")).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: tabName("atajos") })).toHaveAttribute("tabindex", "-1");

    fireEvent.keyDown(first, { key: "ArrowRight" });
    const second = screen.getByRole("tab", { name: tabName("tipos-de-paso") });
    expect(second).toHaveAttribute("aria-selected", "true");
    expect(second).toHaveFocus();
    expect(screen.getByRole("tabpanel")).toHaveAccessibleName(tabName("tipos-de-paso"));

    fireEvent.keyDown(second, { key: "End" });
    const last = screen.getByRole("tab", { name: tabName("preguntas") });
    expect(last).toHaveFocus();
    fireEvent.keyDown(last, { key: "ArrowRight" });
    expect(first).toHaveFocus();
    fireEvent.keyDown(first, { key: "ArrowLeft" });
    expect(last).toHaveFocus();
    fireEvent.keyDown(last, { key: "Home" });
    expect(first).toHaveFocus();
  });

  it("lists every step type with its description and shortcut letter", () => {
    renderCenter();
    act(() => openHelp("tipos-de-paso"));
    const panel = screen.getByRole("tabpanel", { name: tabName("tipos-de-paso") });
    expect(within(panel).getByRole("heading", { name: t("nodeTypes.types.from.label") })).toBeInTheDocument();
    expect(within(panel).getByText(t("nodeTypes.types.group.description"))).toBeInTheDocument();
    expect(within(panel).getAllByText("F").some((el) => el.tagName === "KBD")).toBe(true);
  });

  it("lists «Crear gráfica desde código» right after «JavaScript (avanzado)», without a shortcut", () => {
    const errors = vi.spyOn(console, "error");
    renderCenter();
    act(() => openHelp("tipos-de-paso"));
    const panel = screen.getByRole("tabpanel", { name: tabName("tipos-de-paso") });
    const headings = within(panel).getAllByRole("heading", { level: 3 }).map((heading) => heading.textContent);
    const javascriptIndex = headings.indexOf(t("nodeTypes.types.javascript.label"));
    expect(headings[javascriptIndex + 1]).toBe("Crear gráfica desde código");
    const item = within(panel).getByRole("heading", { name: "Crear gráfica desde código" }).closest("li")!;
    expect(item).toHaveTextContent("Dibuja una gráfica con tu propio código de Observable Plot o d3.");
    expect(item.querySelector("kbd")).toBeNull();
    // Unique React keys: two entries share the type "chart".
    expect(errors.mock.calls.some((call) => String(call[0]).includes("same key"))).toBe(false);
  });

  it("renders keyboard shortcuts and mouse gestures separately; gestures have no <kbd>", () => {
    renderCenter();
    act(() => openHelp("atajos"));
    const panel = screen.getByRole("tabpanel", { name: tabName("atajos") });
    const keyboard = within(panel).getByRole("region", { name: t("help.shortcuts.keyboardHeading") });
    const gestures = within(panel).getByRole("region", { name: t("help.shortcuts.gesturesHeading") });
    expect(keyboard.querySelectorAll("kbd").length).toBeGreaterThan(10);
    for (const group of SHORTCUT_GROUPS) expect(within(keyboard).getByText(group.title)).toBeInTheDocument();
    expect(gestures.querySelectorAll("kbd")).toHaveLength(0);
    expect(within(gestures).getAllByRole("listitem").length).toBeGreaterThan(3);
    expect(within(gestures).getAllByText(/^Con teclado:/).length).toBeGreaterThan(0);
  });

  it("lists the assistant keys: Enter sends and Shift+Enter adds a line", () => {
    renderCenter();
    act(() => openHelp("atajos"));
    const panel = screen.getByRole("tabpanel", { name: tabName("atajos") });
    const region = within(panel).getByRole("region", { name: t("help.shortcuts.assistantHeading") });
    const send = within(region).getByText(t("help.shortcuts.assistantSend")).closest("div") as HTMLElement;
    const newLine = within(region).getByText(t("help.shortcuts.assistantNewLine")).closest("div") as HTMLElement;
    expect(Array.from(send.querySelectorAll("kbd")).map((k) => k.textContent)).toEqual(["Intro"]);
    expect(Array.from(newLine.querySelectorAll("kbd")).map((k) => k.textContent)).toEqual(["Mayús", "Intro"]);
  });

  it("uses Ctrl on other platforms and ⌘ on macOS", () => {
    const platform = vi.spyOn(window.navigator, "platform", "get");
    platform.mockReturnValue("Win32");
    const { unmount } = renderCenter();
    act(() => openHelp("atajos"));
    expect(screen.getAllByText("Ctrl").length).toBeGreaterThan(0);
    expect(screen.queryByText("⌘")).not.toBeInTheDocument();
    unmount();
    act(() => closeHelp());

    platform.mockReturnValue("MacIntel");
    renderCenter();
    act(() => openHelp("atajos"));
    expect(screen.getAllByText("⌘").length).toBeGreaterThan(0);
  });

  it("answers the frequently asked questions", () => {
    renderCenter();
    act(() => openHelp("preguntas"));
    const panel = screen.getByRole("tabpanel", { name: tabName("preguntas") });
    expect(within(panel).getAllByRole("term")).toHaveLength(10);
    expect(within(panel).getByText(t("help.faq.items.autosave.q"))).toBeInTheDocument();
  });

  it("closes with Escape and returns focus to the Ayuda button", () => {
    renderCenter();
    const button = screen.getByRole("button", { name: t("help.button.label") });
    button.focus();
    fireEvent.click(button);
    fireEvent.keyDown(screen.getByRole("tab", { name: tabName("primeros-pasos") }), { key: "Escape" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(button).toHaveFocus();
  });

  it("closes with the close button", () => {
    renderCenter();
    act(() => openHelp());
    fireEvent.click(screen.getByRole("button", { name: t("help.dialog.close") }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});

describe("ShortcutsModal", () => {
  it("shows the help dialog on the shortcuts tab and closes with Escape", () => {
    const onClose = vi.fn();
    render(<ShortcutsModal onClose={onClose} />);
    expect(screen.getByRole("dialog", { name: t("help.dialog.title") })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: tabName("atajos") })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("heading", { name: t("help.shortcuts.keyboardHeading") })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: t("help.shortcuts.gesturesHeading") })).toBeInTheDocument();
    fireEvent.keyDown(screen.getByRole("tab", { name: tabName("atajos") }), { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("can switch to other tabs", () => {
    render(<ShortcutsModal onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole("tab", { name: tabName("preguntas") }));
    expect(screen.getByRole("tabpanel", { name: tabName("preguntas") })).toBeInTheDocument();
  });
});
