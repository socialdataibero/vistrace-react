"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { LuPanelLeftClose, LuPanelLeftOpen } from "react-icons/lu";
import { t } from "@/i18n";
import IconButton from "@/components/ui/IconButton";

/** Device-level preference: outside the "vistrace-" prefix so logout / session expiry do not erase it. */
export const SIDEBAR_STORAGE_KEY = "vt-ui:sidebar-collapsed";
const NARROW_QUERY = "(max-width: 1023px)";
export const SIDEBAR_ID = "vt-sidebar";

function readNarrow(): boolean {
  return typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia(NARROW_QUERY).matches;
}

function readStoredCollapsed(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(SIDEBAR_STORAGE_KEY) === "true";
  } catch {
    // Storage blocked: the sidebar starts open.
    return false;
  }
}

/**
 * Collapsed state of the left sidebar. At 1024px and wider it is a docked panel and the choice is remembered
 * per browser. Below 1024px it is an overlay drawer with its own state: it starts closed whenever the
 * viewport is (or becomes) narrow, and that state is never stored. Returns `[collapsed, setCollapsed, overlay]`.
 */
export function useSidebarCollapsed() {
  const [wideCollapsed, setWideCollapsed] = useState(readStoredCollapsed);
  const [narrow, setNarrow] = useState(readNarrow);
  const [drawerOpen, setDrawerOpen] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const query = window.matchMedia(NARROW_QUERY);
    const handleChange = (event: MediaQueryListEvent) => {
      setNarrow(event.matches);
      if (event.matches) setDrawerOpen(false);
    };
    query.addEventListener?.("change", handleChange);
    return () => query.removeEventListener?.("change", handleChange);
  }, []);

  const setCollapsed = useCallback(
    (value: boolean) => {
      if (narrow) {
        setDrawerOpen(!value);
        return;
      }
      setWideCollapsed(value);
      try {
        window.localStorage.setItem(SIDEBAR_STORAGE_KEY, String(value));
      } catch {
        // Ignore: the preference simply is not remembered.
      }
    },
    [narrow],
  );

  const collapsed = narrow ? !drawerOpen : wideCollapsed;
  return [collapsed, setCollapsed, narrow] as const;
}

interface CanvasSidebarProps {
  collapsed: boolean;
  onCollapsedChange: (collapsed: boolean) => void;
  /** Renders the TitleCard; `trailing` is the hide/show button, `compact` is true for the collapsed card. */
  renderTitle: (options: { trailing: ReactNode; compact: boolean }) => ReactNode;
  pages: ReactNode;
  data: ReactNode;
  /** Whether the "Datos" section is expanded; when it is not, the pages list may use all the height. */
  dataOpen: boolean;
  /** Below 1024px the open sidebar is a drawer over the canvas: Escape or a press outside it closes it. */
  overlay?: boolean;
}

export default function CanvasSidebar({
  collapsed,
  onCollapsedChange,
  renderTitle,
  pages,
  data,
  dataOpen,
  overlay = false,
}: CanvasSidebarProps) {
  const asideRef = useRef<HTMLElement>(null);
  const hideRef = useRef<HTMLButtonElement>(null);
  const showRef = useRef<HTMLButtonElement>(null);
  const movedByUserRef = useRef(false);
  /** Whether keyboard focus is inside the full sidebar, so a collapse it did not ask for can keep it in place. */
  const focusInsideRef = useRef(false);

  // Keep keyboard focus on the toggle that replaces the one just activated. When the sidebar collapses on its
  // own (the viewport crossed 1024px) while focus was inside it, focus goes to "Mostrar panel", not <body>.
  useEffect(() => {
    const focusWasInside = focusInsideRef.current;
    focusInsideRef.current = false;
    if (movedByUserRef.current) {
      movedByUserRef.current = false;
      (collapsed ? showRef : hideRef).current?.focus();
      return;
    }
    if (!collapsed || !focusWasInside) return;
    const active = document.activeElement;
    if (!active || active === document.body) showRef.current?.focus();
  }, [collapsed]);

  const toggle = (value: boolean) => {
    movedByUserRef.current = true;
    onCollapsedChange(value);
  };

  const onCollapsedChangeRef = useRef(onCollapsedChange);
  useLayoutEffect(() => {
    onCollapsedChangeRef.current = onCollapsedChange;
  });

  // Drawer mode: close with Escape (unless a dialog or another control handled it) or a press elsewhere in the app.
  useEffect(() => {
    if (!overlay || collapsed) return;
    const close = () => {
      movedByUserRef.current = true;
      onCollapsedChangeRef.current(true);
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      if (document.querySelector('[aria-modal="true"]')) return;
      close();
    };
    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Node) || asideRef.current?.contains(target)) return;
      // Menus, dialogs and tooltips are portaled outside the app root: a press there is not "outside".
      const appRoot = asideRef.current?.closest(".vt-app") ?? asideRef.current?.parentElement;
      if (!appRoot?.contains(target)) return;
      close();
    };
    document.addEventListener("keydown", handleKeyDown);
    document.addEventListener("pointerdown", handlePointerDown, true);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.removeEventListener("pointerdown", handlePointerDown, true);
    };
  }, [overlay, collapsed]);

  if (collapsed) {
    return (
      <aside aria-label={t("shell.app.sidebarLabel")} className="vt-sidebar-card panel pointer-events-auto">
        {renderTitle({
          compact: true,
          trailing: (
            <IconButton
              ref={showRef}
              label={t("shell.app.showSidebar")}
              icon={LuPanelLeftOpen}
              aria-expanded={false}
              onClick={() => toggle(false)}
            />
          ),
        })}
      </aside>
    );
  }

  return (
    <aside
      ref={asideRef}
      id={SIDEBAR_ID}
      aria-label={t("shell.app.sidebarLabel")}
      className="vt-sidebar pointer-events-auto"
      data-data-open={dataOpen ? "true" : "false"}
      data-overlay={overlay ? "true" : undefined}
      onFocus={() => {
        focusInsideRef.current = true;
      }}
      onBlur={(event) => {
        const next = event.relatedTarget;
        focusInsideRef.current = next instanceof Node && Boolean(asideRef.current?.contains(next));
      }}
    >
      <div className="vt-sidebar__header">
        {renderTitle({
          compact: false,
          trailing: (
            <IconButton
              ref={hideRef}
              label={t("shell.app.hideSidebar")}
              icon={LuPanelLeftClose}
              aria-expanded
              aria-controls={SIDEBAR_ID}
              onClick={() => toggle(true)}
            />
          ),
        })}
      </div>
      <div className="vt-sidebar__pages">{pages}</div>
      <div className="vt-sidebar__data">{data}</div>
    </aside>
  );
}
