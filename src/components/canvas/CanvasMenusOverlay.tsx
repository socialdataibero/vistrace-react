"use client";

import React, { useLayoutEffect, useRef } from "react";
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

export default function CanvasMenusOverlay({
  canvasContextMenu,
  nodeContextMenu,
  frameContextMenu,
  edgeContextMenu = null,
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
        <div {...focusHandlers}>
          <ContextMenu
            title={nodeContextMenuTitle}
            items={nodeContextMenuItems}
            className="context-menu absolute z-50"
            style={{ left: nodeContextMenu.x, top: nodeContextMenu.y }}
            onClick={(event) => event.stopPropagation()}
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
