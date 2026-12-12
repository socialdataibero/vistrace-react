import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, renderHook, screen, within } from "@testing-library/react";
import { t } from "@/i18n";
import { formatDateTime } from "@/i18n/format";
import { canvasStoreApi } from "@/stores/canvasStore";
import { useIberoStore } from "@/stores/iberoStore";
import { closeHelp, useHelpStore } from "@/lib/helpState";
import { iberoContext } from "@/test/iberoFixtures";
import HelpCenter from "@/components/help/HelpCenter";
import TitleCard from "./TitleCard";

const stateOf = (id?: string) => JSON.stringify({ canvas: id ? { id, pages: [] } : { pages: [] }, dag: { nodes: {}, edges: [] }, nodePositions: {} });
const ownData = stateOf("canvas-1");
const snapshots = [
  { id: "old", timestamp: "2026-01-01T10:00:00.000Z", label: "Untitled Canvas", data: ownData },
  { id: "new", timestamp: "2026-02-01T10:00:00.000Z", label: "Antes del cambio", data: ownData },
];

const originalScrollIntoView = HTMLElement.prototype.scrollIntoView;
afterEach(() => {
  HTMLElement.prototype.scrollIntoView = originalScrollIntoView;
});

beforeEach(() => {
  canvasStoreApi.setState({ id: "canvas-1", title: "Untitled Canvas", snapshots });
  useIberoStore.getState().setContext(null);
  closeHelp();
});

function openMenu() {
  fireEvent.click(screen.getByRole("button", { name: t("shell.titleCard.menu") }));
  return screen.getByRole("menu", { name: t("shell.titleCard.menu") });
}

describe("TitleCard", () => {
  it("shows the analysis title in Spanish as the h1 and renames it", () => {
    render(<TitleCard />);
    const heading = screen.getByRole("heading", { level: 1, name: t("common.defaults.untitledAnalysis") });
    // The heading holds exactly the title; the rename hint describes the button from outside it.
    expect(heading.textContent).toBe(t("common.defaults.untitledAnalysis"));
    expect(within(heading).getByRole("button")).toHaveAccessibleDescription(t("shell.titleCard.renameHint"));
    fireEvent.click(within(heading).getByRole("button"));
    const input = screen.getByRole("textbox", { name: t("shell.titleCard.nameInput") });
    expect(input).toHaveValue(t("common.defaults.untitledAnalysis"));
    fireEvent.change(input, { target: { value: "   " } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(canvasStoreApi.getState().title).toBe("Untitled Canvas");

    fireEvent.click(within(screen.getByRole("heading", { level: 1 })).getByRole("button"));
    const again = screen.getByRole("textbox", { name: t("shell.titleCard.nameInput") });
    fireEvent.change(again, { target: { value: "Ventas 2024" } });
    fireEvent.keyDown(again, { key: "Escape" });
    expect(canvasStoreApi.getState().title).toBe("Untitled Canvas");

    fireEvent.click(within(screen.getByRole("heading", { level: 1 })).getByRole("button"));
    const third = screen.getByRole("textbox", { name: t("shell.titleCard.nameInput") });
    fireEvent.change(third, { target: { value: "Ventas 2024" } });
    fireEvent.keyDown(third, { key: "Enter" });
    expect(canvasStoreApi.getState().title).toBe("Ventas 2024");
  });

  it("shows the Ibero Data badge when a context exists", () => {
    const { rerender } = render(<TitleCard />);
    expect(screen.getByText(t("shell.titleCard.badgeDefault"))).toBeInTheDocument();
    useIberoStore.getState().setContext({ ...iberoContext(), datasetTitle: "Censo" });
    rerender(<TitleCard />);
    expect(screen.getByText(t("shell.titleCard.badgeIbero", { dataset: "Censo" }))).toBeInTheDocument();
  });

  it("follows the menu button pattern and has no close item", () => {
    render(<TitleCard onSharePage={vi.fn()} onExportVistrace={vi.fn()} onImportVistrace={vi.fn()} />);
    const trigger = screen.getByRole("button", { name: t("shell.titleCard.menu") });
    expect(trigger).toHaveAttribute("aria-haspopup", "menu");
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    const menu = openMenu();
    expect(trigger).toHaveAttribute("aria-expanded", "true");
    expect(trigger).toHaveAttribute("aria-controls", menu.id);
    const items = within(menu).getAllByRole("menuitem");
    expect(items[0]).toHaveFocus();
    expect(items.map((item) => item.textContent).join("|")).not.toMatch(/cerrar|close|cancelar/i);
    fireEvent.keyDown(menu, { key: "ArrowDown" });
    expect(items[1]).toHaveFocus();
    fireEvent.keyDown(menu, { key: "End" });
    expect(items.at(-1)).toHaveFocus();
    fireEvent.keyDown(menu, { key: "Escape" });
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();

    openMenu();
    fireEvent.mouseDown(document.body);
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });

  it("lists saved versions newest first with es-MX dates and marks the open one", () => {
    render(<TitleCard activeVersionId="old" />);
    const menu = openMenu();
    const group = within(menu).getByRole("group", { name: t("shell.versions.ownGroupName") });
    expect(group).toHaveAccessibleDescription(t("shell.versions.helper"));
    expect(within(group).getByText(t("shell.versions.ownGroup"))).toBeInTheDocument();
    const entries = within(group).getAllByRole("menuitem");
    expect(entries[0]).toHaveTextContent("Antes del cambio");
    expect(entries[0]).toHaveTextContent(formatDateTime(snapshots[1].timestamp));
    expect(entries[1]).toHaveTextContent(t("common.defaults.untitledAnalysis"));
    expect(entries[1]).toHaveAttribute("aria-current", "true");
    expect(screen.getByRole("status")).toHaveTextContent(t("shell.versions.viewing", { label: t("common.defaults.untitledAnalysis") }));
    // Only one analysis has versions: no second group.
    expect(within(menu).queryByRole("group", { name: t("shell.versions.otherGroupName") })).not.toBeInTheDocument();
  });

  it("says an unreadable version cannot be opened, not that it belongs to another analysis", () => {
    const broken = { id: "y", timestamp: "2026-04-02T10:00:00.000Z", label: "Dañada", data: "{" };
    canvasStoreApi.setState({ snapshots: [broken] });
    render(<TitleCard />);
    const menu = openMenu();
    fireEvent.click(within(menu).getByRole("menuitem", { name: /Dañada/ }));
    const dialog = screen.getByRole("dialog", { name: t("shell.versions.invalidTitle") });
    expect(dialog).toHaveTextContent(t("shell.versions.invalidMessage"));
    expect(screen.queryByRole("dialog", { name: t("shell.versions.openForeignTitle") })).toBeNull();
  });

  it("still opens a version whose data is valid but has no analysis id (only unparseable ones are unreadable)", () => {
    const noId = { id: "z", timestamp: "2026-04-02T10:00:00.000Z", label: "Sin id", data: stateOf() };
    canvasStoreApi.setState({ snapshots: [noId] });
    render(<TitleCard />);
    const menu = openMenu();
    fireEvent.click(within(menu).getByRole("menuitem", { name: /Sin id/ }));
    expect(screen.queryByRole("dialog", { name: t("shell.versions.invalidTitle") })).toBeNull();
  });

  it("lists every stored version: this analysis first, then other analyses and unreadable ones, inside one scroller", () => {
    const many = Array.from({ length: 8 }, (_, index) => ({
      id: `v${index}`,
      timestamp: `2026-03-0${index + 1}T10:00:00.000Z`,
      label: `Versión ${index}`,
      data: ownData,
    }));
    const foreign = { id: "x", timestamp: "2026-04-01T10:00:00.000Z", label: "De otro análisis", data: stateOf("other") };
    const broken = { id: "y", timestamp: "2026-04-02T10:00:00.000Z", label: "Dañada", data: "{" };
    canvasStoreApi.setState({ snapshots: [...many, foreign, broken] });
    render(<TitleCard activeVersionId="v0" />);
    const menu = openMenu();
    const own = within(menu).getByRole("group", { name: t("shell.versions.ownGroupName") });
    const entries = within(own).getAllByRole("menuitem");
    expect(entries).toHaveLength(8);
    expect(entries[0]).toHaveTextContent("Versión 7");
    expect(entries[7]).toHaveTextContent("Versión 0");
    expect(entries[7]).toHaveAttribute("aria-current", "true");
    const other = within(menu).getByRole("group", { name: t("shell.versions.otherGroupName") });
    expect(within(other).getByText(t("shell.versions.otherGroup"))).toBeInTheDocument();
    expect(within(other).getAllByRole("menuitem").map((item) => item.textContent)).toEqual([
      expect.stringContaining("Dañada"),
      expect.stringContaining("De otro análisis"),
    ]);
    const scroller = menu.querySelector("[data-versions-list]");
    expect(scroller).toHaveClass("max-h-60", "overflow-y-auto");
    expect(scroller).toContainElement(own);
    expect(scroller).toContainElement(other);
  });

  it("scrolls the open version into view when the menu opens", () => {
    const scrolled: Element[] = [];
    HTMLElement.prototype.scrollIntoView = vi.fn(function (this: HTMLElement) {
      scrolled.push(this);
    });
    const many = Array.from({ length: 12 }, (_, index) => ({
      id: `v${index}`,
      timestamp: new Date(Date.UTC(2026, 2, index + 1)).toISOString(),
      label: `Versión ${index}`,
      data: ownData,
    }));
    canvasStoreApi.setState({ snapshots: many });
    render(<TitleCard activeVersionId="v1" />);
    const menu = openMenu();
    const current = menu.querySelector<HTMLElement>('[aria-current="true"]')!;
    expect(current).toHaveTextContent("Versión 1");
    expect(scrolled).toContain(current);
    expect(HTMLElement.prototype.scrollIntoView).toHaveBeenCalledWith({ block: "nearest" });
  });

  it("describes the empty versions group without bare paragraphs inside the menu", () => {
    canvasStoreApi.setState({ snapshots: [] });
    render(<TitleCard />);
    const menu = openMenu();
    const group = within(menu).getByRole("group", { name: t("shell.versions.ownGroupName") });
    expect(group).toHaveAccessibleDescription(`${t("shell.versions.helper")} ${t("shell.versions.empty")}`);
    expect(menu.querySelector("p")).toBeNull();
  });

  it("says this analysis has no versions yet when only other analyses have some", () => {
    canvasStoreApi.setState({ snapshots: [{ id: "x", timestamp: "2026-04-01T10:00:00.000Z", label: "Ajena", data: stateOf("other") }] });
    render(<TitleCard />);
    const group = within(openMenu()).getByRole("group", { name: t("shell.versions.ownGroupName") });
    expect(group).toHaveAccessibleDescription(`${t("shell.versions.helper")} ${t("shell.versions.emptyOwn")}`);
  });

  it("warns that a version of another analysis replaces the current analysis", () => {
    const onRestoreSnapshot = vi.fn();
    const foreign = { id: "x", timestamp: "2026-04-01T10:00:00.000Z", label: "Ajena", data: stateOf("other") };
    canvasStoreApi.setState({ snapshots: [...snapshots, foreign] });
    render(<TitleCard onRestoreSnapshot={onRestoreSnapshot} />);
    fireEvent.click(within(openMenu()).getByRole("menuitem", { name: /Ajena/ }));
    const dialog = screen.getByRole("dialog", { name: t("shell.versions.openForeignTitle") });
    expect(dialog).toHaveTextContent(
      t("shell.versions.openForeignMessage", { label: "Ajena", date: formatDateTime(foreign.timestamp) }),
    );
    fireEvent.click(within(dialog).getByRole("button", { name: t("shell.versions.openForeignConfirm") }));
    expect(onRestoreSnapshot).toHaveBeenCalledWith("x");

    fireEvent.click(within(openMenu()).getByRole("menuitem", { name: /Antes del cambio/ }));
    expect(screen.getByRole("dialog", { name: t("shell.versions.openTitle") })).toBeInTheDocument();
  });

  it("confirms before opening a version", () => {
    const onRestoreSnapshot = vi.fn();
    render(<TitleCard onRestoreSnapshot={onRestoreSnapshot} />);
    fireEvent.click(within(openMenu()).getByRole("menuitem", { name: /Antes del cambio/ }));
    const dialog = screen.getByRole("dialog", { name: t("shell.versions.openTitle") });
    fireEvent.click(within(dialog).getByRole("button", { name: t("common.actions.cancel") }));
    expect(onRestoreSnapshot).not.toHaveBeenCalled();
    fireEvent.click(within(openMenu()).getByRole("menuitem", { name: /Antes del cambio/ }));
    fireEvent.click(screen.getByRole("button", { name: t("shell.versions.openConfirm") }));
    expect(onRestoreSnapshot).toHaveBeenCalledWith("new");
  });

  it.each([
    ["a.m.", new Date(2026, 1, 1, 11, 32)],
    ["p.m.", new Date(2026, 1, 1, 15, 5)],
  ])("confirmation text never ends a date with two periods (%s)", (_suffix, when) => {
    const own = { id: "t", timestamp: when.toISOString(), label: "Cierre", data: ownData };
    canvasStoreApi.setState({ snapshots: [own] });
    render(<TitleCard onRestoreSnapshot={vi.fn()} />);
    fireEvent.click(within(openMenu()).getByRole("menuitem", { name: /Cierre/ }));
    const dialog = screen.getByRole("dialog", { name: t("shell.versions.openTitle") });
    expect(dialog).toHaveTextContent(formatDateTime(when));
    expect(dialog.textContent).not.toMatch(/\.\./);
  });

  describe("«Viendo versión» strip", () => {
    const longName = "Cierre de ventas del segundo trimestre con ajustes de la dirección";
    const setWidths = (scroll: number, client: number) => {
      vi.spyOn(HTMLElement.prototype, "scrollWidth", "get").mockReturnValue(scroll);
      vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(client);
    };
    const mountStrip = () => {
      canvasStoreApi.setState({ snapshots: [{ id: "long", timestamp: "2026-02-01T10:00:00.000Z", label: longName, data: ownData }] });
      render(<TitleCard activeVersionId="long" />);
      return screen.getByRole("status");
    };
    const focusVisible = () => {
      const original = Element.prototype.matches;
      vi.spyOn(Element.prototype, "matches").mockImplementation(function (this: Element, selector: string) {
        return selector === ":focus-visible" ? true : original.call(this, selector);
      });
    };
    afterEach(() => vi.restoreAllMocks());

    it("when the name is cut, takes the focus and shows the full name in a tooltip", () => {
      focusVisible();
      setWidths(300, 120);
      const strip = mountStrip();
      expect(strip).toHaveAttribute("tabindex", "0");
      act(() => strip.focus());
      expect(document.querySelector(".vt-tooltip")).toHaveTextContent(t("shell.versions.viewing", { label: longName }));
    });

    it("when the name fits, adds no tab stop and no tooltip", () => {
      focusVisible();
      setWidths(100, 120);
      const strip = mountStrip();
      expect(strip).not.toHaveAttribute("tabindex");
      act(() => strip.focus());
      expect(document.querySelector(".vt-tooltip")).toBeNull();
    });

    it("does not make a screen reader read the name twice", () => {
      setWidths(300, 120);
      const strip = mountStrip();
      expect(strip).not.toHaveAttribute("aria-describedby");
    });
  });

  it("asks for the version name", () => {
    const onSaveSnapshot = vi.fn();
    render(<TitleCard onSaveSnapshot={onSaveSnapshot} />);
    fireEvent.click(within(openMenu()).getByRole("menuitem", { name: t("shell.versions.save") }));
    const input = screen.getByRole("textbox", { name: t("shell.versions.nameLabel") });
    expect((input as HTMLInputElement).value.startsWith(t("common.defaults.untitledAnalysis"))).toBe(true);
    fireEvent.change(input, { target: { value: "Primera entrega" } });
    fireEvent.click(screen.getByRole("button", { name: t("shell.versions.saveButton") }));
    expect(onSaveSnapshot).toHaveBeenCalledWith("Primera entrega");
  });

  it("does not open the file picker when the import confirmation is cancelled", () => {
    const click = vi.spyOn(HTMLInputElement.prototype, "click");
    const onExportVistrace = vi.fn();
    render(<TitleCard onImportVistrace={vi.fn()} onExportVistrace={onExportVistrace} />);
    fireEvent.click(within(openMenu()).getByRole("menuitem", { name: t("shell.titleCard.importCopy") }));
    const dialog = screen.getByRole("dialog", { name: t("shell.importCopy.title") });
    expect(dialog).toHaveAccessibleDescription(t("shell.importCopy.message"));
    expect(within(dialog).getByRole("button", { name: t("shell.importCopy.downloadFirst") })).toHaveAccessibleDescription(
      t("shell.importCopy.downloadNote"),
    );
    expect(within(dialog).getByRole("button", { name: t("common.actions.cancel") })).toHaveFocus();
    fireEvent.click(within(dialog).getByRole("button", { name: t("shell.importCopy.downloadFirst") }));
    expect(onExportVistrace).toHaveBeenCalledTimes(1);
    fireEvent.click(within(dialog).getByRole("button", { name: t("common.actions.cancel") }));
    expect(click).not.toHaveBeenCalled();

    fireEvent.click(within(openMenu()).getByRole("menuitem", { name: t("shell.titleCard.importCopy") }));
    fireEvent.click(screen.getByRole("button", { name: t("shell.importCopy.chooseFile") }));
    expect(click).toHaveBeenCalledTimes(1);
  });

  it("opens help from the menu", () => {
    render(<TitleCard />);
    fireEvent.click(within(openMenu()).getByRole("menuitem", { name: t("shell.titleCard.help") }));
    const { result } = renderHook(() => useHelpStore((state) => state));
    expect(result.current).toEqual({ open: true, tab: "primeros-pasos" });
  });

  it("gives focus back to the menu button when the help opened from the menu closes", () => {
    render(
      <>
        <TitleCard />
        <HelpCenter enableWelcome={false} />
      </>,
    );
    fireEvent.click(within(openMenu()).getByRole("menuitem", { name: t("shell.titleCard.help") }));
    const dialog = screen.getByRole("dialog", { name: t("help.dialog.title") });
    fireEvent.keyDown(dialog, { key: "Escape" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: t("shell.titleCard.menu") })).toHaveFocus();
  });

  it("renders the save status slot", () => {
    render(<TitleCard saveStatus={<span>estado</span>} />);
    expect(screen.getByText("estado")).toBeInTheDocument();
  });
});
