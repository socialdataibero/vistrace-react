"use client";

import React, { useEffect, useLayoutEffect, useRef } from "react";
import { createPortal } from "react-dom";
import AddAnalysisStepMenu from "@/components/canvas/AddAnalysisStepMenu";
import ContextMenu from "@/components/ui/ContextMenu";
import { ContextMenuItem } from "@/lib/contextMenu";
import { NodePaletteGroup } from "@/lib/nodeConfig";
import { NodeConfig, NodeType } from "@/types/nodes";

interface CanvasMenusOverlayProps {
  canvasContextMenu: {
    x: number;
    y: number;
    canvasX: number;
    canvasY: number;
  } | null;
  nodeContextMenu: {
    x: number;
    y: number;
  } | null;
  frameContextMenu: {
    x: number;
    y: number;
  } | null;
  edgeContextMenu?: {
    x: number;
    y: number;
  } | null;
  /**
   * "connect": the step menu lists where the step can be connected. Each view is mounted as its own menu,
   * so focus goes to its first item (a menu that only swapped its items would lose focus to the step).
   */
  nodeContextMenuView?: "actions" | "connect";
  nodeContextMenuTitle: string;
  nodeContextMenuItems: ContextMenuItem[];
  frameContextMenuTitle: string;
  frameContextMenuItems: ContextMenuItem[];
  edgeContextMenuTitle?: string;
  edgeContextMenuItems?: ContextMenuItem[];
  nodeGroups: NodePaletteGroup[];
  onAddNode: (type: NodeType, position?: { x: number; y: number }, config?: Partial<NodeConfig>) => void;
  onCloseMenus: () => void;
}

/**
 * Remembers what had focus when a menu opened and gives focus back to it when the menu closes
 * while focus was inside it (Escape, Tab or choosing an item), so keyboard users never land on <body>.
 */
function useMenuFocusReturn(open: boolean) {
  const returnFocusRef = useRef<HTMLElement | null>(null);
  const focusInsideRef = useRef(false);

  useLayoutEffect(() => {
    if (!open) return;
    const active = document.activeElement;
    returnFocusRef.current = active instanceof HTMLElement && active !== document.body ? active : null;
    focusInsideRef.current = false;

    return () => {
      const target = returnFocusRef.current;
      if (!focusInsideRef.current || !target) return;
      queueMicrotask(() => {
        const current = document.activeElement;
        if ((!current || current === document.body) && target.isConnected) {
          target.focus({ preventScroll: true });
        }
      });
    };
  }, [open]);

  const focusHandlers = {
    onFocus: () => {
      focusInsideRef.current = true;
    },
    onBlur: (event: React.FocusEvent) => {
      if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
        focusInsideRef.current = false;
      }
    },
  };

  return { returnFocusRef, focusHandlers };
}

const VIEWPORT_MARGIN = 8;

export default function CanvasMenusOverlay({
  canvasContextMenu,
  nodeContextMenu,
  frameContextMenu,
  edgeContextMenu = null,
  nodeContextMenuView = "actions",
  nodeContextMenuTitle,
  nodeContextMenuItems,
  frameContextMenuTitle,
  frameContextMenuItems,
  edgeContextMenuTitle = "",
  edgeContextMenuItems = [],
  nodeGroups,
  onAddNode,
  onCloseMenus,
}: CanvasMenusOverlayProps) {
  const open = Boolean(canvasContextMenu || nodeContextMenu || frameContextMenu || edgeContextMenu);
  const { returnFocusRef, focusHandlers } = useMenuFocusReturn(open);

  // The step menu grows with the connections of the step and its "connect" view can be long: keep it whole
  // inside the window (same rule as the add-step menu), so every item can be seen when it is reached with
  // the arrow keys.
  const nodeMenuHostRef = useRef<HTMLDivElement>(null);
  const nodeMenuX = nodeContextMenu?.x;
  const nodeMenuY = nodeContextMenu?.y;
  const nodeMenuItemCount = nodeContextMenuItems.length;
  useLayoutEffect(() => {
    const menu = nodeMenuHostRef.current?.querySelector<HTMLElement>("[role='menu']");
    if (!menu || nodeMenuX === undefined || nodeMenuY === undefined || typeof window === "undefined") return;
    menu.style.left = `${nodeMenuX}px`;
    menu.style.top = `${nodeMenuY}px`;
    const rect = menu.getBoundingClientRect();
    const overflowY = rect.bottom - (window.innerHeight - VIEWPORT_MARGIN);
    const overflowX = rect.right - (window.innerWidth - VIEWPORT_MARGIN);
    if (overflowY > 0) menu.style.top = `${Math.max(VIEWPORT_MARGIN, nodeMenuY - overflowY)}px`;
    if (overflowX > 0) menu.style.left = `${Math.max(VIEWPORT_MARGIN, nodeMenuX - overflowX)}px`;
  }, [nodeMenuX, nodeMenuY, nodeContextMenuView, nodeMenuItemCount]);

  // Enter on «Conectar con…» swaps the menu for the list of targets and focus lands on the first one. A key
  // held down until the system repeats it would then choose that target (a focused button is clicked once
  // per repeated Enter): while Enter is down, only its first press counts. The key-up is listened to on the
  // document, wherever focus ends up.
  const enterDownRef = useRef(false);
  const nodeMenuOpen = Boolean(nodeContextMenu);
  useEffect(() => {
    if (!nodeMenuOpen) return;
    enterDownRef.current = false;
    const handleKeyUp = (event: KeyboardEvent) => {
      if (event.key === "Enter") enterDownRef.current = false;
    };
    document.addEventListener("keyup", handleKeyUp, true);
    return () => document.removeEventListener("keyup", handleKeyUp, true);
  }, [nodeMenuOpen]);
  const ignoreHeldEnter = (event: React.KeyboardEvent) => {
    if (event.key !== "Enter") return;
    if (event.repeat || enterDownRef.current) {
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    enterDownRef.current = true;
  };

  return (
    <>
      {canvasContextMenu ? (
        <div {...focusHandlers}>
          <AddAnalysisStepMenu
            x={canvasContextMenu.x}
            y={canvasContextMenu.y}
            canvasX={canvasContextMenu.canvasX}
            canvasY={canvasContextMenu.canvasY}
            groups={nodeGroups}
            onAddNode={onAddNode}
            onClose={onCloseMenus}
            triggerRef={returnFocusRef}
          />
        </div>
      ) : null}

      {nodeContextMenu ? (
        <div {...focusHandlers} ref={nodeMenuHostRef} onKeyDownCapture={ignoreHeldEnter}>
          <ContextMenu
            key={nodeContextMenuView}
            title={nodeContextMenuTitle}
            items={nodeContextMenuItems}
            className={`context-menu absolute z-50 max-h-[min(80vh,36rem)] overflow-y-auto${
              nodeContextMenuView === "connect" ? " max-w-[22rem]" : ""
            }`}
            style={{ left: nodeContextMenu.x, top: nodeContextMenu.y }}
            onClick={(event) => event.stopPropagation()}
            // A press on the menu outside its items (title, scroll bar) must not reach the canvas: with the hand
            // tool it would close the menu and start panning. Same as «Agregar paso».
            onMouseDown={(event) => event.stopPropagation()}
            onClose={onCloseMenus}
            triggerRef={returnFocusRef}
          />
        </div>
      ) : null}

      {frameContextMenu && typeof document !== "undefined"
        ? createPortal(
            <div {...focusHandlers}>
              <ContextMenu
                title={frameContextMenuTitle}
                items={frameContextMenuItems}
                className="context-menu fixed z-[120]"
                style={{ left: frameContextMenu.x, top: frameContextMenu.y }}
                onClick={(event) => event.stopPropagation()}
                onClose={onCloseMenus}
                triggerRef={returnFocusRef}
              />
            </div>,
            document.body
          )
        : null}

      {edgeContextMenu && typeof document !== "undefined"
        ? createPortal(
            <div {...focusHandlers}>
              <ContextMenu
                title={edgeContextMenuTitle}
                items={edgeContextMenuItems}
                className="context-menu fixed z-[120]"
                style={{ left: edgeContextMenu.x, top: edgeContextMenu.y }}
                onClick={(event) => event.stopPropagation()}
                onClose={onCloseMenus}
                triggerRef={returnFocusRef}
              />
            </div>,
            document.body
          )
        : null}
    </>
  );
}
