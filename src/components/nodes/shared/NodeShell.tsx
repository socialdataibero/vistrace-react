"use client";

import React, { useState, useRef, useEffect, useId } from "react";
import { createPortal } from "react-dom";
import type { IconType } from "react-icons";
import { LuChevronDown, LuChevronRight, LuEllipsisVertical, LuPlus } from "react-icons/lu";
import ContextMenu from "@/components/ui/ContextMenu";
import IconButton from "@/components/ui/IconButton";
import Tooltip from "@/components/ui/Tooltip";
import { useMenuKeyboard } from "@/hooks/useMenuKeyboard";
import { useJoinErrorContext } from "@/hooks/useJoinErrorContext";
import { t } from "@/i18n";
import { ResizeDirection } from "@/lib/canvasInteractionTypes";
import { buildNodeOptionsMenuItems } from "@/lib/contextMenuActions";
import { CONTEXT_MENU_NODE_GROUPS } from "@/lib/nodeConfig";
import { CANVAS_VIEWPORT_CHANGE_EVENT } from "@/lib/canvasViewportEvents";
import { getInputPortOffsetPercent } from "@/lib/inputPorts";
import { getNodeHeaderColor } from "@/lib/nodeColors";
import { getNodeTypeLabel } from "@/lib/utils";
import { getNodeTypeIcon } from "@/lib/iconography";
import { NodeConfig, NodeType } from "@/types/nodes";
import NodeErrorNotice from "./NodeErrorNotice";
import { usePointerHeld } from "./usePointerHeld";

const RESIZE_DIRECTIONS: ResizeDirection[] = ["n", "s", "e", "w", "ne", "nw", "se", "sw"];

interface Props {
  nodeType: string;
  nodeId: string;
  nodeName?: string;
  status: string;
  error?: string;
  isSelected: boolean;
  /** The step is one of several selected: «⋮» acts on the whole selection, so its items say so. */
  inMultiSelection?: boolean;
  presentationMode?: boolean;
  onDragStart: (e: React.MouseEvent) => void;
  onPortDragStart: () => void;
  onDelete: () => void;
  onCopy?: () => void;
  onDuplicate?: () => void;
  onAddDownstream?: (type: NodeType, config?: Partial<NodeConfig>) => void;
  /** Name in the type badge when the step kind has its own (e.g. «Crear gráfica desde código»). */
  typeLabel?: string;
  /** Icon in the type badge when the step kind has its own. */
  typeIcon?: IconType;
  children: React.ReactNode;
  showInputPort?: boolean;
  inputPortCount?: number;
  showOutputPort?: boolean;
  collapsed?: boolean;
  onToggleCollapse?: () => void;
  onResizeStart?: (direction: ResizeDirection, e: React.MouseEvent<HTMLDivElement>) => void;
  fillParent?: boolean;
  /**
   * Called when the step root itself receives keyboard focus (not pointer focus), so the owner can select
   * the step through the same path a click uses.
   */
  onKeyboardFocus?: () => void;
}

export default function NodeShell({
  nodeType,
  nodeId,
  nodeName,
  status,
  error,
  isSelected,
  inMultiSelection = false,
  presentationMode = false,
  onDragStart,
  onPortDragStart,
  onDelete,
  onCopy,
  onDuplicate,
  onAddDownstream,
  typeLabel,
  typeIcon,
  children,
  showInputPort = true,
  inputPortCount = 1,
  showOutputPort = true,
  collapsed,
  onToggleCollapse,
  onResizeStart,
  fillParent = false,
  onKeyboardFocus,
}: Props) {
  const scope = inMultiSelection && isSelected ? ("selection" as const) : ("node" as const);
  const label = getNodeTypeLabel(nodeType);
  const headerColor = getNodeHeaderColor(nodeType);
  const errorContext = useJoinErrorContext(nodeId, nodeType);

  const [addMenuOpen, setAddMenuOpen] = useState(false);
  const [optionsOpen, setOptionsOpen] = useState(false);
  const addMenuButtonRef = useRef<HTMLButtonElement>(null);
  const addMenuContentRef = useRef<HTMLDivElement>(null);
  const optionsButtonRef = useRef<HTMLButtonElement>(null);
  const optionsContentRef = useRef<HTMLDivElement>(null);
  const [addMenuPosition, setAddMenuPosition] = useState({ top: 0, left: 0 });
  const [optionsMenuPosition, setOptionsMenuPosition] = useState({ top: 0, left: 0 });

  // A pointer press focuses the root too; only keyboard focus selects (a click selects on its own and
  // Shift+click must not be undone by a focus-driven single selection).
  const pointerPressRef = useRef(false);
  const pointerResetRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (pointerResetRef.current) clearTimeout(pointerResetRef.current);
  }, []);

  // After a menu item runs, its menuitem unmounts: focus goes to a sensible element, never to <body>.
  // Requested through state and applied in an effect, once the menu has closed.
  const [focusRequest, setFocusRequest] = useState<{ target: "options" | "add"; n: number } | null>(null);
  const restoreFocusTo = (target: "options" | "add") =>
    setFocusRequest((prev) => ({ target, n: (prev?.n ?? 0) + 1 }));
  useEffect(() => {
    if (!focusRequest) return;
    const element = focusRequest.target === "options" ? optionsButtonRef.current : addMenuButtonRef.current;
    element?.focus({ preventScroll: true });
  }, [focusRequest]);

  const closeAddMenu = React.useCallback(() => setAddMenuOpen(false), [setAddMenuOpen]);
  const closeOptionsMenu = React.useCallback(() => setOptionsOpen(false), [setOptionsOpen]);
  const onAddMenuKeyDown = useMenuKeyboard({
    open: addMenuOpen,
    menuRef: addMenuContentRef,
    triggerRef: addMenuButtonRef,
    onClose: closeAddMenu,
  });

  // Close menus on outside click
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      const target = e.target as Node;
      const clickedAddButton = addMenuButtonRef.current?.contains(target);
      const clickedAddMenu = addMenuContentRef.current?.contains(target);
      const clickedOptionsButton = optionsButtonRef.current?.contains(target);
      const clickedOptionsMenu = optionsContentRef.current?.contains(target);
      if (!clickedAddButton && !clickedAddMenu) {
        setAddMenuOpen(false);
      }
      if (!clickedOptionsButton && !clickedOptionsMenu) {
        setOptionsOpen(false);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  useEffect(() => {
    const handleViewportChange = () => {
      setAddMenuOpen(false);
      setOptionsOpen(false);
    };

    window.addEventListener(CANVAS_VIEWPORT_CHANGE_EVENT, handleViewportChange);
    return () => {
      window.removeEventListener(CANVAS_VIEWPORT_CHANGE_EVENT, handleViewportChange);
    };
  }, []);

  useEffect(() => {
    if (!addMenuOpen) return;

    const updatePosition = () => {
      const rect = addMenuButtonRef.current?.getBoundingClientRect();
      if (!rect) return;

      const menuWidth = 250;
      const gap = 14;
      const viewportPadding = 12;
      const preferredLeft = rect.right + gap;
      const fitsRight = preferredLeft + menuWidth < window.innerWidth - viewportPadding;
      const left = fitsRight
        ? preferredLeft
        : Math.max(viewportPadding, rect.left - gap - menuWidth);
      // Keep the whole menu inside the window: it is taller than the room below a step near the bottom.
      const menuHeight = addMenuContentRef.current?.getBoundingClientRect().height ?? 0;
      const top = Math.max(
        viewportPadding,
        Math.min(rect.top + 26, window.innerHeight - viewportPadding - menuHeight)
      );

      setAddMenuPosition({ left, top });
    };

    updatePosition();
    window.addEventListener("scroll", updatePosition, true);
    window.addEventListener("resize", updatePosition);
    return () => {
      window.removeEventListener("scroll", updatePosition, true);
      window.removeEventListener("resize", updatePosition);
    };
  }, [addMenuOpen]);

  useEffect(() => {
    if (!optionsOpen) return;

    const updatePosition = () => {
      const rect = optionsButtonRef.current?.getBoundingClientRect();
      if (!rect) return;

      const menuWidth = 160;
      const viewportPadding = 12;
      const left = Math.min(
        window.innerWidth - menuWidth - viewportPadding,
        Math.max(viewportPadding, rect.right - menuWidth)
      );
      const top = Math.min(
        window.innerHeight - viewportPadding,
        rect.bottom + 6
      );

      setOptionsMenuPosition({ left, top });
    };

    updatePosition();
    window.addEventListener("scroll", updatePosition, true);
    window.addEventListener("resize", updatePosition);
    return () => {
      window.removeEventListener("scroll", updatePosition, true);
      window.removeEventListener("resize", updatePosition);
    };
  }, [optionsOpen]);

  const pointerHeld = usePointerHeld();

  const handleHeaderMouseDown = (e: React.MouseEvent) => {
    if (presentationMode) return;
    const target = e.target as HTMLElement;
    // A tooltip bubble lives in a portal, but React still bubbles its events through the header.
    if (!e.currentTarget.contains(target)) return;
    if (target.closest("button, input, select, textarea")) return;
    onDragStart(e);
  };

  const handleWheelCapture = (e: React.WheelEvent<HTMLDivElement>) => {
    if (e.ctrlKey || e.metaKey) return;
    e.stopPropagation();
  };

  const handleRootMouseDownCapture = () => {
    pointerPressRef.current = true;
    if (pointerResetRef.current) clearTimeout(pointerResetRef.current);
    pointerResetRef.current = setTimeout(() => { pointerPressRef.current = false; }, 0);
  };

  const handleRootFocus = (e: React.FocusEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget || presentationMode) return;
    if (pointerPressRef.current) return;
    onKeyboardFocus?.();
  };

  const displayName = nodeName || `${label}_${nodeId.slice(0, 6)}`;
  const rootLabelKey = status === "error"
    ? "nodes.shell.rootLabelError"
    : status === "running"
      ? "nodes.shell.rootLabelRunning"
      : "nodes.shell.rootLabel";
  const rootLabel = t(rootLabelKey, { type: typeLabel ?? label, name: displayName });
  // The selection is drawn with a border only: a screen reader hears it as the step's description (the name
  // stays the same), since keyboard focus can be on a step outside a selection of several.
  const selectedDescriptionId = useId();
  const describeSelected = isSelected && !presentationMode;
  const actionsLabel = t("nodes.shell.actions", { name: displayName });
  const optionsMenuItems = buildNodeOptionsMenuItems({
    scope,
    onCopy: () => {
      onCopy?.();
      setOptionsOpen(false);
      restoreFocusTo("options");
    },
    onDuplicate: () => {
      onDuplicate?.();
      setOptionsOpen(false);
      restoreFocusTo("options");
    },
    onDelete: () => {
      // The owner moves focus to the nearest remaining step (InfiniteCanvas.handleDeleteNodes) before
      // this step unmounts. If it did not, focus would fall to <body> with the menu: park it on the canvas
      // now, synchronously, because this component may already be gone when an effect would run.
      onDelete();
      const active = document.activeElement;
      const inOwnMenu = active?.closest("[data-owner-node-id]")?.getAttribute("data-owner-node-id") === nodeId;
      if (!active || active === document.body || inOwnMenu) {
        document.getElementById("lienzo")?.focus({ preventScroll: true });
      }
      setOptionsOpen(false);
    },
  });
  // Announce the error only if it appeared or changed while this step was on screen.
  const [initialError, setInitialError] = useState(error);
  if (!error && initialError !== undefined) setInitialError(undefined);
  const announceError = Boolean(error) && error !== initialError;

  return (
    <div
      data-node-id={nodeId}
      data-collapsed={collapsed ? "true" : undefined}
      role="group"
      aria-label={rootLabel}
      aria-describedby={describeSelected ? selectedDescriptionId : undefined}
      tabIndex={presentationMode ? undefined : 0}
      onMouseDownCapture={handleRootMouseDownCapture}
      onFocus={handleRootFocus}
      className={`data-node ${presentationMode ? "presentation-node" : ""} ${isSelected ? "selected" : ""} ${status === "error" ? "error" : ""} ${status === "running" ? "running" : ""}`}
      style={{ position: "relative", width: "100%", height: fillParent ? "100%" : undefined }}
    >
      {describeSelected ? (
        <span id={selectedDescriptionId} hidden>
          {t("nodes.shell.selected")}
        </span>
      ) : null}
      {/* Input port */}
      {showInputPort && Array.from({ length: inputPortCount }).map((_, inputIndex) => (
        <Tooltip
          key={`input-${inputIndex}`}
          label={
            inputPortCount > 1
              ? t("nodes.shell.portInputN", { n: inputIndex + 1 })
              : t("nodes.shell.portInput")
          }
          placement="left"
          disabled={pointerHeld}
        >
          <div
            className="port input"
            aria-hidden="true"
            data-input-index={inputIndex}
            style={{
              background: headerColor,
              top: `${getInputPortOffsetPercent(inputPortCount, inputIndex)}%`,
            }}
          />
        </Tooltip>
      ))}

      {/* Output port */}
      {showOutputPort && (
        <Tooltip label={t("nodes.shell.portOutput")} placement="right" disabled={pointerHeld}>
          <div
            className="port output"
            aria-hidden="true"
            style={{ background: headerColor }}
            onMouseDown={(e) => {
              // No text selection while the connection is dragged across other steps (as the resize handles).
              e.preventDefault();
              e.stopPropagation();
              onPortDragStart();
            }}
          />
        </Tooltip>
      )}

      {/* [+] Add downstream button: just outside the corner, so it does not cover the ne resize handle */}
      {onAddDownstream && !presentationMode && (
        <div
          className="absolute z-20"
          style={{ top: -12, right: -32 }}
        >
          <IconButton
            ref={addMenuButtonRef}
            label={t("nodes.shell.addNext", { name: displayName })}
            icon={LuPlus}
            size="sm"
            aria-haspopup="menu"
            aria-expanded={addMenuOpen}
            onClick={(e) => { e.stopPropagation(); setAddMenuOpen((v) => !v); }}
            className={`rounded-full border-2 bg-white shadow hover:border-accent-ink hover:text-accent-ink ${
              isSelected ? "border-focus" : "border-border-strong"
            }`}
          />
        </div>
      )}

      {addMenuOpen && typeof document !== "undefined" && createPortal(
        <div
          ref={addMenuContentRef}
          data-owner-node-id={nodeId}
          role="menu"
          tabIndex={-1}
          aria-label={t("nodes.shell.addMenuTitle")}
          className="context-menu node-add-dropdown fixed"
          style={{
            top: addMenuPosition.top,
            left: addMenuPosition.left,
            maxHeight: "calc(100vh - 24px)",
            overflowY: "auto",
          }}
          onKeyDown={onAddMenuKeyDown}
        >
          <div className="context-menu-label" aria-hidden="true">{t("nodes.shell.addMenuTitle")}</div>
          {CONTEXT_MENU_NODE_GROUPS.map((group, groupIndex) => (
            <React.Fragment key={group.id}>
              {groupIndex > 0 && <div role="separator" className="context-menu-separator" />}
              <div role="group" aria-label={group.label}>
                <div className="context-menu-label" aria-hidden="true">{group.label}</div>
                {group.items.map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    role="menuitem"
                    tabIndex={-1}
                    className="context-menu-item"
                    onClick={(e) => {
                      e.stopPropagation();
                      onAddDownstream?.(item.type, item.config);
                      setAddMenuOpen(false);
                      restoreFocusTo("add");
                    }}
                  >
                    {React.createElement(item.icon, { className: "h-4 w-4", "aria-hidden": true, focusable: "false" })}
                    {item.label}
                  </button>
                ))}
              </div>
            </React.Fragment>
          ))}
        </div>,
        document.body
      )}

      {onResizeStart && !presentationMode && RESIZE_DIRECTIONS.map((direction) => (
        <div
          key={direction}
          className={`resize-handle resize-${direction}`}
          onMouseDown={(e) => {
            e.stopPropagation();
            onResizeStart(direction, e);
          }}
        />
      ))}

      <div className="data-node-inner">
        {/* Header */}
        <div
          className={`node-header ${presentationMode ? "presentation-header" : ""}`}
          onMouseDown={handleHeaderMouseDown}
        >
          {/* Type badge */}
          <span
            className="node-header-type"
            style={{ background: headerColor }}
          >
            {React.createElement(typeIcon ?? getNodeTypeIcon(nodeType), {
              className: "h-3.5 w-3.5",
            })}
            <span>{typeLabel ?? label}</span>
          </span>

          {/* Collapse toggle */}
          {onToggleCollapse && !presentationMode && (
            <IconButton
              label={collapsed ? t("nodes.shell.expand", { name: displayName }) : t("nodes.shell.collapse", { name: displayName })}
              icon={collapsed ? LuChevronRight : LuChevronDown}
              size="sm"
              aria-expanded={!collapsed}
              onClick={(e) => { e.stopPropagation(); onToggleCollapse(); }}
            />
          )}

          {/* Node name */}
          <Tooltip label={displayName} disabled={pointerHeld}><span className="node-name">{displayName}</span></Tooltip>

          {/* Status */}
          {!presentationMode && status === "running" && (
            <span
              role="img"
              aria-label={t("nodes.shell.statusRunning")}
              className="status-badge running flex-shrink-0"
            >
              <span aria-hidden="true" className="animate-spin inline-block">↻</span>
            </span>
          )}
          {!presentationMode && status === "error" && (
            <span
              role="img"
              aria-label={t("nodes.shell.statusError")}
              className="status-badge error flex-shrink-0"
            >
              <span aria-hidden="true">!</span>
            </span>
          )}

          {/* ⋮ Options menu */}
          {!presentationMode && <div className="relative flex-shrink-0">
            <IconButton
              ref={optionsButtonRef}
              label={actionsLabel}
              icon={LuEllipsisVertical}
              size="sm"
              aria-haspopup="menu"
              aria-expanded={optionsOpen}
              onClick={(e) => { e.stopPropagation(); setOptionsOpen((v) => !v); }}
            />
            {optionsOpen && typeof document !== "undefined" && createPortal(
              <div ref={optionsContentRef} data-owner-node-id={nodeId}>
                <ContextMenu
                  title={actionsLabel}
                  items={optionsMenuItems}
                  className="context-menu fixed"
                  style={{ top: optionsMenuPosition.top, left: optionsMenuPosition.left, minWidth: "160px", zIndex: 2000 }}
                  onClose={closeOptionsMenu}
                  triggerRef={optionsButtonRef}
                />
              </div>,
              document.body
            )}
          </div>}
        </div>

        {/* Error message */}
        {error && <NodeErrorNotice key={error} error={error} context={errorContext} announce={announceError} />}

        {/* Body */}
        {!collapsed && (
          <div
            className={`node-body subtle-scrollbar ${presentationMode ? "presentation-body" : ""}`}
            onWheelCapture={handleWheelCapture}
          >
            {children}
          </div>
        )}
      </div>
    </div>
  );
}
