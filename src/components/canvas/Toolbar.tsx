"use client";

import React, { useId, useRef, useState } from "react";
import type { IconType } from "react-icons";
import IconButton from "@/components/ui/IconButton";
import { t } from "@/i18n";
import { APP_ICONS } from "@/lib/iconography";
import { TOOLBAR_NODE_GROUPS } from "@/lib/nodeConfig";
import { cn } from "@/lib/utils";
import { useUIStore } from "@/stores/uiStore";
import { NodeType } from "@/types/nodes";

interface Props {
  onAddNode: (type: NodeType, position?: { x: number; y: number }) => string;
}

interface ToolbarButton {
  key: string;
  label: string;
  icon: IconType;
  shortcut?: string;
  pressed?: boolean;
  onClick: () => void;
}

interface ToolbarGroup {
  id: string;
  label: string;
  buttons: ToolbarButton[];
}

/**
 * Bottom bar to add steps. WAI-ARIA toolbar: one Tab stop, arrows / Home / End move between buttons.
 * Group labels become visually hidden (still announced) when the bar does not fit with them.
 */
export default function Toolbar({ onAddNode }: Props) {
  const toggleStylePanel = useUIStore((s) => s.toggleStylePanel);
  const toggleAIPanel = useUIStore((s) => s.toggleAIPanel);
  const stylePanelOpen = useUIStore((s) => s.stylePanelOpen);
  const aiPanelOpen = useUIStore((s) => s.aiPanelOpen);
  const idPrefix = useId();
  const [activeIndex, setActiveIndex] = useState(0);
  const buttonRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const groups: ToolbarGroup[] = [
    ...TOOLBAR_NODE_GROUPS.map((group) => ({
      id: group.id,
      label: group.label,
      buttons: group.items.map(({ type, icon, label, shortcut }) => ({
        key: type,
        label,
        icon,
        shortcut,
        onClick: () => onAddNode(type),
      })),
    })),
    {
      id: "assist",
      label: t("nodeTypes.groups.assist"),
      buttons: [
        {
          key: "style-panel",
          label: t("toolbar.stylePanel"),
          icon: APP_ICONS.stylePanel,
          pressed: stylePanelOpen,
          onClick: toggleStylePanel,
        },
        {
          key: "ai-assistant",
          label: t("toolbar.aiAssistant"),
          icon: APP_ICONS.aiAssistant,
          pressed: aiPanelOpen,
          onClick: toggleAIPanel,
        },
      ],
    },
  ];

  const groupOffsets = groups.map((_, groupIndex) =>
    groups.slice(0, groupIndex).reduce((total, group) => total + group.buttons.length, 0)
  );
  const buttonCount = groups.reduce((total, group) => total + group.buttons.length, 0);

  const focusButton = (index: number) => {
    const next = (index + buttonCount) % buttonCount;
    setActiveIndex(next);
    buttonRefs.current[next]?.focus();
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const current = buttonRefs.current.indexOf(document.activeElement as HTMLButtonElement);
    if (current === -1) return;
    let next: number | null = null;
    if (event.key === "ArrowRight") next = current + 1;
    else if (event.key === "ArrowLeft") next = current - 1;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = buttonCount - 1;
    if (next === null) return;
    event.preventDefault();
    event.stopPropagation();
    focusButton(next);
  };

  return (
    <div
      role="toolbar"
      aria-label={t("toolbar.label")}
      aria-orientation="horizontal"
      // Full width of the bottom bar (container queries need a width that does not depend on the
      // content). Only the visible panel takes the pointer: the transparent strips beside it let
      // clicks, drags, wheel and pinch reach the canvas. Inline so no unlayered chrome rule overrides it.
      className="@container w-full max-w-full overflow-x-auto [scrollbar-width:thin]"
      style={{ pointerEvents: "none" }}
      onKeyDown={handleKeyDown}
    >
      <div className="panel mx-auto flex w-max items-stretch gap-2 px-2 py-2" style={{ pointerEvents: "auto" }}>
        {groups.map((group, groupIndex) => {
          const labelId = `${idPrefix}-${group.id}`;
          return (
            <div
              key={group.id}
              role="group"
              aria-labelledby={labelId}
              className="flex shrink-0 flex-col justify-between rounded-xl border border-slate-200 bg-surface px-2 py-1.5"
            >
              <span
                id={labelId}
                className="text-[10px] font-semibold uppercase tracking-[0.12em] text-ink-muted @max-[38rem]:sr-only"
              >
                {group.label}
              </span>
              <div className="mt-1 flex items-center gap-1 @max-[38rem]:mt-0">
                {group.buttons.map((button, buttonIndex) => {
                  const index = groupOffsets[groupIndex] + buttonIndex;
                  return (
                    <IconButton
                      key={button.key}
                      ref={(element) => {
                        buttonRefs.current[index] = element;
                      }}
                      label={button.label}
                      icon={button.icon}
                      shortcut={button.shortcut}
                      ariaKeyShortcuts={button.shortcut}
                      pressed={button.pressed}
                      tabIndex={index === activeIndex ? 0 : -1}
                      className={cn("toolbar-btn", button.pressed && "active")}
                      onFocus={() => setActiveIndex(index)}
                      onClick={button.onClick}
                    />
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
