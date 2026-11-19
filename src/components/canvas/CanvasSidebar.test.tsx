import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, renderHook, screen, act } from "@testing-library/react";
import { t } from "@/i18n";
import CanvasSidebar, { SIDEBAR_STORAGE_KEY, useSidebarCollapsed } from "./CanvasSidebar";

afterEach(() => {
  vi.unstubAllGlobals();
});

/** A controllable `matchMedia` for the "(max-width: 1023px)" query. */
function stubViewport(narrow: boolean) {
  const listeners = new Set<(event: MediaQueryListEvent) => void>();
  const state = { matches: narrow };
  vi.stubGlobal("matchMedia", (query: string) => ({
    media: query,
    get matches() {
      return state.matches;
    },
    addEventListener: (_: string, listener: (event: MediaQueryListEvent) => void) => listeners.add(listener),
    removeEventListener: (_: string, listener: (event: MediaQueryListEvent) => void) => listeners.delete(listener),
  }));
  return (next: boolean) => {
    state.matches = next;
    act(() => listeners.forEach((listener) => listener({ matches: next } as MediaQueryListEvent)));
  };
}

function Drawer() {
  const [collapsed, setCollapsed, overlay] = useSidebarCollapsed();
  return (
    <div className="vt-app">
      <CanvasSidebar
        collapsed={collapsed}
        onCollapsedChange={setCollapsed}
        overlay={overlay}
        dataOpen
        renderTitle={({ trailing }) => <div>{trailing}</div>}
        pages={<nav aria-label="Páginas" />}
        data={<section aria-label="Datos" />}
      />
      <main id="lienzo" tabIndex={-1}>
        <button type="button">En el lienzo</button>
      </main>
    </div>
  );
}

function renderSidebar(collapsed: boolean, onCollapsedChange = vi.fn()) {
  return render(
    <CanvasSidebar
      collapsed={collapsed}
      onCollapsedChange={onCollapsedChange}
      dataOpen
      renderTitle={({ trailing, compact }) => (
        <div>
          <h1>{compact ? "compacto" : "completo"}</h1>
          {trailing}
        </div>
      )}
      pages={<nav aria-label="Páginas" />}
      data={<section aria-label="Datos" />}
    />,
  );
}

describe("CanvasSidebar", () => {
  it("renders the title, pages and data inside the named aside", () => {
    const onCollapsedChange = vi.fn();
    renderSidebar(false, onCollapsedChange);
    const aside = screen.getByRole("complementary", { name: t("shell.app.sidebarLabel") });
    expect(aside).toContainElement(screen.getByRole("navigation", { name: "Páginas" }));
    expect(aside).toContainElement(screen.getByRole("region", { name: "Datos" }));
    const hide = screen.getByRole("button", { name: t("shell.app.hideSidebar") });
    expect(hide).toHaveAttribute("aria-expanded", "true");
    fireEvent.click(hide);
    expect(onCollapsedChange).toHaveBeenCalledWith(true);
  });

  it("shows only the compact card when collapsed", () => {
    const onCollapsedChange = vi.fn();
    renderSidebar(true, onCollapsedChange);
    expect(screen.getByRole("heading", { name: "compacto" })).toBeInTheDocument();
    expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: t("shell.app.showSidebar") }));
    expect(onCollapsedChange).toHaveBeenCalledWith(false);
  });

  it("remembers the collapsed state and survives blocked storage", () => {
    localStorage.setItem(SIDEBAR_STORAGE_KEY, "true");
    const { result } = renderHook(() => useSidebarCollapsed());
    expect(result.current[0]).toBe(true);
    act(() => result.current[1](false));
    expect(localStorage.getItem(SIDEBAR_STORAGE_KEY)).toBe("false");

    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    const blocked = renderHook(() => useSidebarCollapsed());
    expect(() => act(() => blocked.result.current[1](true))).not.toThrow();
    expect(blocked.result.current[0]).toBe(true);
  });

  it("uses a storage key that logout does not erase", () => {
    expect(SIDEBAR_STORAGE_KEY).toBe("vt-ui:sidebar-collapsed");
  });

  it("below 1024px starts closed whatever the stored preference, and never stores the drawer state", () => {
    localStorage.setItem(SIDEBAR_STORAGE_KEY, "false");
    stubViewport(true);
    render(<Drawer />);
    expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: t("shell.app.showSidebar") }));
    expect(screen.getByRole("navigation", { name: "Páginas" })).toBeInTheDocument();
    expect(localStorage.getItem(SIDEBAR_STORAGE_KEY)).toBe("false");
  });

  it("closes the drawer with Escape and returns focus to Mostrar panel", () => {
    stubViewport(true);
    render(<Drawer />);
    fireEvent.click(screen.getByRole("button", { name: t("shell.app.showSidebar") }));
    fireEvent.keyDown(screen.getByRole("button", { name: t("shell.app.hideSidebar") }), { key: "Escape" });
    expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: t("shell.app.showSidebar") })).toHaveFocus();
  });

  it("closes the drawer on a press outside it, but not on a press inside or in a portaled menu", () => {
    stubViewport(true);
    render(<Drawer />);
    fireEvent.click(screen.getByRole("button", { name: t("shell.app.showSidebar") }));
    fireEvent.pointerDown(screen.getByRole("navigation", { name: "Páginas" }));
    const portaled = document.createElement("div");
    document.body.appendChild(portaled);
    fireEvent.pointerDown(portaled);
    expect(screen.getByRole("navigation", { name: "Páginas" })).toBeInTheDocument();
    fireEvent.pointerDown(screen.getByRole("button", { name: "En el lienzo" }));
    expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: t("shell.app.showSidebar") })).toHaveFocus();
  });

  it("closes the drawer when the viewport becomes narrow and restores the stored choice when wide", () => {
    const setNarrow = stubViewport(false);
    render(<Drawer />);
    expect(screen.getByRole("navigation", { name: "Páginas" })).toBeInTheDocument();
    setNarrow(true);
    expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
    setNarrow(false);
    expect(screen.getByRole("navigation", { name: "Páginas" })).toBeInTheDocument();
  });

  it("moves focus to Mostrar panel when crossing 1024px with focus inside the sidebar", () => {
    const setNarrow = stubViewport(false);
    render(<Drawer />);
    screen.getByRole("button", { name: t("shell.app.hideSidebar") }).focus();
    setNarrow(true);
    expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: t("shell.app.showSidebar") })).toHaveFocus();
  });

  it("leaves focus alone when crossing 1024px with focus elsewhere", () => {
    const setNarrow = stubViewport(false);
    render(<Drawer />);
    const outside = screen.getByRole("button", { name: "En el lienzo" });
    screen.getByRole("button", { name: t("shell.app.hideSidebar") }).focus();
    outside.focus();
    setNarrow(true);
    expect(outside).toHaveFocus();
  });

  it("does not react to Escape or outside presses when docked (1024px and wider)", () => {
    stubViewport(false);
    render(<Drawer />);
    fireEvent.keyDown(document.body, { key: "Escape" });
    fireEvent.pointerDown(screen.getByRole("button", { name: "En el lienzo" }));
    expect(screen.getByRole("navigation", { name: "Páginas" })).toBeInTheDocument();
  });
});
