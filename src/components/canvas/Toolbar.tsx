"use client";

import React, { useCallback, useEffect, useId, useRef, useState } from "react";
import type { IconType } from "react-icons";
import IconButton from "@/components/ui/IconButton";
import VisuallyHidden from "@/components/ui/VisuallyHidden";
import type { AIAssistantStatus } from "@/components/panels/AIPanel";
import { t } from "@/i18n";
import { APP_ICONS } from "@/lib/iconography";
import { TOOLBAR_NODE_GROUPS, type AddNodeHandler } from "@/lib/nodeConfig";
import { cn } from "@/lib/utils";
import { useUIStore } from "@/stores/uiStore";

interface Props {
  onAddNode: AddNodeHandler;
  /** The assistant button driven by CanvasApp. Without it the button reads and toggles the store. */
  ai?: { pressed: boolean; status: AIAssistantStatus; onToggle: () => void };
}

interface ToolbarButton {
  key: string;
  label: string;
  icon: IconType;
  shortcut?: string;
  pressed?: boolean;
  /** id of a visually hidden description; also shows the small dot on the button. */
  describedBy?: string;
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
/**
 * Up to this many hidden pixels on a side the bar shows no fade: the panel and group padding at the edge
 * (about 17 px) plus a sliver of a button. Fading that little would dim a button that is almost whole.
 */
const TOOLBAR_FADE_MIN_HIDDEN = 24;

function hiddenCue(hidden: number): number {
  const px = Math.round(hidden);
  return px > TOOLBAR_FADE_MIN_HIDDEN ? px : 0;
}

export default function Toolbar({ onAddNode, ai }: Props) {
  const toggleStylePanel = useUIStore((s) => s.toggleStylePanel);
  const toggleAIPanel = useUIStore((s) => s.toggleAIPanel);
  const stylePanelOpen = useUIStore((s) => s.stylePanelOpen);
  const aiPanelOpen = useUIStore((s) => s.aiPanelOpen);
  const idPrefix = useId();
  const [activeIndex, setActiveIndex] = useState(0);
  const scrollerRef = useRef<HTMLDivElement>(null);
  const [more, setMore] = useState({ start: 0, end: 0 });
  const buttonRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const aiDescriptionId = `${idPrefix}-ai-status`;
  const aiDescription =
    ai?.status === "working"
      ? t("toolbar.aiAssistantWorking")
      : ai?.status === "waiting"
        ? t("toolbar.aiAssistantWaiting")
        : ai?.status === "unread"
          ? t("toolbar.aiAssistantUnread")
          : null;

  /**
   * Pixels each side still hides, or 0 when that side shows no cue: the bar fades there
   * (src/styles/canvas-chrome.css) so it does not look cut, never wider than what is hidden.
   */
  const updateMore = useCallback(() => {
    const el = scrollerRef.current;
    if (!el) return;
    const start = hiddenCue(el.scrollLeft);
    const end = hiddenCue(el.scrollWidth - el.clientWidth - el.scrollLeft);
    setMore((current) => (current.start === start && current.end === end ? current : { start, end }));
  }, []);

  useEffect(() => {
    updateMore();
    const el = scrollerRef.current;
    window.addEventListener("resize", updateMore);
    const observer = typeof ResizeObserver === "undefined" || !el ? null : new ResizeObserver(updateMore);
    if (el) observer?.observe(el);
    if (el?.firstElementChild) observer?.observe(el.firstElementChild);
    return () => {
      window.removeEventListener("resize", updateMore);
      observer?.disconnect();
    };
  }, [updateMore]);

  const groups: ToolbarGroup[] = [
    ...TOOLBAR_NODE_GROUPS.map((group) => ({
      id: group.id,
      label: group.label,
      buttons: group.items.map(({ key, type, icon, label, shortcut, config }) => ({
        key,
        label,
        icon,
        shortcut,
        onClick: () => onAddNode(type, undefined, config),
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
          pressed: ai ? ai.pressed : aiPanelOpen,
          describedBy: aiDescription ? aiDescriptionId : undefined,
          onClick: ai ? ai.onToggle : toggleAIPanel,
        },
      ],
    },
  ];

  const groupOffsets = groups.map((_, groupIndex) =>
    groups.slice(0, groupIndex).reduce((total, group) => total + group.buttons.length, 0)
  );
  const buttonCount = groups.reduce((total, group) => total + group.buttons.length, 0);

  /**
   * Brings a keyboard-focused button out of the faded edge. Chromium only scrolls on focus when the button is
   * wholly out of view; scrollIntoView also moves a half-hidden one and keeps the scroll-padding of the bar.
   * Without a behavior it follows the CSS scroll-behavior, which reduced motion keeps instant.
   */
  const revealButton = (button: HTMLElement | null | undefined) => {
    button?.scrollIntoView?.({ inline: "nearest", block: "nearest" });
  };

  const focusButton = (index: number) => {
    const next = (index + buttonCount) % buttonCount;
    setActiveIndex(next);
    const button = buttonRefs.current[next];
    button?.focus();
    revealButton(button);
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
      ref={scrollerRef}
      className="toolbar-scroll @container w-full max-w-full overflow-x-auto [scrollbar-width:thin]"
      data-more-start={more.start > 0 || undefined}
      data-more-end={more.end > 0 || undefined}
      style={
        {
          pointerEvents: "none",
          "--toolbar-hidden-start": `${more.start}px`,
          "--toolbar-hidden-end": `${more.end}px`,
        } as React.CSSProperties
      }
      onScroll={updateMore}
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
                      data-toolbar-key={button.key}
                      aria-describedby={button.describedBy}
                      className={cn("toolbar-btn", button.pressed && "active", button.describedBy && "relative")}
                      onFocus={(event) => {
                        setActiveIndex(index);
                        // Tab into the bar: same as the arrows. A click does not move the bar under the pointer.
                        if (event.currentTarget.matches(":focus-visible")) revealButton(event.currentTarget);
                      }}
                      onClick={button.onClick}
                    >
                      {button.describedBy ? <span className="vt-ai-dot" /> : null}
                    </IconButton>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
      {aiDescription ? <VisuallyHidden id={aiDescriptionId}>{aiDescription}</VisuallyHidden> : null}
    </div>
  );
}
