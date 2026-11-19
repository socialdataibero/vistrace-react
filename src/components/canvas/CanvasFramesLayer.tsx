"use client";

import React from "react";
import { t } from "@/i18n";
import { displayFrameName } from "@/i18n/display";
import { CanvasFrame } from "@/types/canvas";

interface CanvasFramesLayerProps {
  frames: CanvasFrame[];
  selectedFrameId: string | null;
  onFrameDragStart: (frameId: string) => (event: React.MouseEvent) => void;
  onFrameRightClick: (frameId: string) => (event: React.MouseEvent) => void;
  onFrameSelect: (frameId: string) => (event: React.MouseEvent) => void;
  /** Frame whose title is being edited inline. */
  renamingFrameId?: string | null;
  onRenameFrame?: (frameId: string, name: string) => void;
  onRenameEnd?: () => void;
}

function FrameRenameInput({
  frame,
  onCommit,
  onCancel,
}: {
  frame: CanvasFrame;
  onCommit: (name: string) => void;
  onCancel: () => void;
}) {
  const initialName = displayFrameName(frame.name);
  const doneRef = React.useRef(false);
  const inputRef = React.useRef<HTMLInputElement>(null);

  // Layout effect: focus must land before the closing menu tries to return it elsewhere.
  React.useLayoutEffect(() => {
    inputRef.current?.focus({ preventScroll: true });
    inputRef.current?.select();
  }, []);

  const finish = (value: string | null) => {
    if (doneRef.current) return;
    doneRef.current = true;
    const name = value?.trim();
    if (name && name !== initialName) onCommit(name);
    else onCancel();
  };

  return (
    <input
      type="text"
      aria-label={t("canvas.frame.renameInput")}
      defaultValue={initialName}
      ref={inputRef}
      className="w-48 rounded border border-border-strong bg-surface px-1 text-xs text-ink"
      onMouseDown={(event) => event.stopPropagation()}
      onClick={(event) => event.stopPropagation()}
      onKeyDown={(event) => {
        if (event.key === "Enter") {
          event.preventDefault();
          finish(event.currentTarget.value);
        } else if (event.key === "Escape") {
          event.preventDefault();
          event.stopPropagation();
          finish(null);
        }
      }}
      onBlur={(event) => finish(event.currentTarget.value)}
    />
  );
}

export default function CanvasFramesLayer({
  frames,
  selectedFrameId,
  onFrameDragStart,
  onFrameRightClick,
  onFrameSelect,
  renamingFrameId = null,
  onRenameFrame,
  onRenameEnd,
}: CanvasFramesLayerProps) {
  return (
    <>
      {frames.map((frame) => (
        <div
          key={frame.id}
          style={{ pointerEvents: "auto" }}
          onContextMenu={onFrameRightClick(frame.id)}
        >
          <div
            className={`canvas-frame ${selectedFrameId === frame.id ? "selected" : ""}`}
            style={{
              left: frame.x,
              top: frame.y,
              width: frame.width,
              height: frame.height,
            }}
            onMouseDown={onFrameDragStart(frame.id)}
            onClick={onFrameSelect(frame.id)}
          >
            <div className="canvas-frame-title">
              {renamingFrameId === frame.id && onRenameFrame ? (
                <FrameRenameInput
                  frame={frame}
                  onCommit={(name) => {
                    onRenameFrame(frame.id, name);
                    onRenameEnd?.();
                  }}
                  onCancel={() => onRenameEnd?.()}
                />
              ) : (
                displayFrameName(frame.name)
              )}
            </div>
          </div>
        </div>
      ))}
    </>
  );
}
