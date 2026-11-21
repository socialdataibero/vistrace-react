"use client";

import React, { useId, useLayoutEffect, useRef } from "react";
import { t } from "@/i18n";
import { useMenuKeyboard } from "@/hooks/useMenuKeyboard";
import { NodePaletteGroup } from "@/lib/nodeConfig";
import { NodeConfig, NodeType } from "@/types/nodes";

interface AddAnalysisStepMenuProps {
  x: number;
  y: number;
  canvasX: number;
  canvasY: number;
  groups: NodePaletteGroup[];
  onAddNode: (type: NodeType, position?: { x: number; y: number }, config?: Partial<NodeConfig>) => void;
  onClose: () => void;
  /** Where focus goes back on Escape / Tab. */
  triggerRef?: React.RefObject<HTMLElement | null>;
}

const VIEWPORT_MARGIN = 8;

export default function AddAnalysisStepMenu({
  x,
  y,
  canvasX,
  canvasY,
  groups,
  onAddNode,
  onClose,
  triggerRef,
}: AddAnalysisStepMenuProps) {
  const menuRef = useRef<HTMLDivElement>(null);
  const idPrefix = useId();
  const onKeyDown = useMenuKeyboard({ open: true, menuRef, triggerRef, onClose });

  // Keep the whole menu inside the window (it can be opened near an edge or at the canvas centre).
  useLayoutEffect(() => {
    const menu = menuRef.current;
    if (!menu || typeof window === "undefined") return;
    const rect = menu.getBoundingClientRect();
    const overflowY = rect.bottom - (window.innerHeight - VIEWPORT_MARGIN);
    const overflowX = rect.right - (window.innerWidth - VIEWPORT_MARGIN);
    if (overflowY > 0) menu.style.top = `${Math.max(VIEWPORT_MARGIN, y - overflowY)}px`;
    if (overflowX > 0) menu.style.left = `${Math.max(VIEWPORT_MARGIN, x - overflowX)}px`;
  }, [x, y]);

  return (
    <div
      ref={menuRef}
      role="menu"
      tabIndex={-1}
      aria-label={t("canvas.addStepMenu.title")}
      className="context-menu absolute z-50 max-h-[min(80vh,36rem)] max-w-[20rem] overflow-y-auto"
      style={{ left: x, top: y }}
      onClick={(event) => event.stopPropagation()}
      onMouseDown={(event) => event.stopPropagation()}
      onKeyDown={onKeyDown}
    >
      <div className="context-menu-label" aria-hidden="true">
        {t("canvas.addStepMenu.title")}
      </div>
      {groups.map((group, groupIndex) => (
        <React.Fragment key={group.id}>
          {groupIndex > 0 ? <div role="separator" className="context-menu-separator" /> : null}
          <div role="group" aria-label={group.label}>
            <div className="context-menu-label" aria-hidden="true">
              {group.label}
            </div>
            {group.items.map((item) => {
              const labelId = `${idPrefix}-${item.key}-label`;
              const descriptionId = `${idPrefix}-${item.key}-description`;
              return (
                <button
                  key={item.key}
                  type="button"
                  role="menuitem"
                  tabIndex={-1}
                  aria-labelledby={labelId}
                  aria-describedby={descriptionId}
                  className="context-menu-item text-left"
                  onClick={() => {
                    onAddNode(item.type, { x: canvasX, y: canvasY }, item.config);
                    onClose();
                  }}
                >
                  {React.createElement(item.icon, {
                    className: "h-4 w-4 flex-shrink-0",
                    "aria-hidden": true,
                    focusable: "false",
                  })}
                  <span className="flex min-w-0 flex-col">
                    <span id={labelId}>{item.label}</span>
                    <span id={descriptionId} className="whitespace-normal text-[11px] leading-snug text-ink-muted">
                      {item.description}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        </React.Fragment>
      ))}
    </div>
  );
}
