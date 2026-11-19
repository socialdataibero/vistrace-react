import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { t } from "@/i18n";
import type { CanvasFrame } from "@/types/canvas";
import CanvasFramesLayer from "./CanvasFramesLayer";

const frame = { id: "f1", name: "Frame 2", x: 0, y: 0, width: 100, height: 100, nodeIds: [], pageId: "p1" } satisfies CanvasFrame;
const handler = () => () => {};

function setup(renamingFrameId: string | null = null) {
  const onRenameFrame = vi.fn();
  const onRenameEnd = vi.fn();
  render(
    <CanvasFramesLayer
      frames={[frame]}
      selectedFrameId={null}
      onFrameDragStart={handler}
      onFrameRightClick={handler}
      onFrameSelect={handler}
      renamingFrameId={renamingFrameId}
      onRenameFrame={onRenameFrame}
      onRenameEnd={onRenameEnd}
    />
  );
  return { onRenameFrame, onRenameEnd };
}

describe("CanvasFramesLayer", () => {
  it("shows legacy frame names in Spanish", () => {
    setup();
    expect(screen.getByText(t("common.defaults.frameName", { n: 2 }))).toBeInTheDocument();
  });

  it("renames through a labelled, focused input", async () => {
    const user = userEvent.setup();
    const { onRenameFrame, onRenameEnd } = setup("f1");
    const input = screen.getByRole("textbox", { name: t("canvas.frame.renameInput") });
    expect(input).toHaveFocus();
    await user.clear(input);
    await user.type(input, "Resumen{Enter}");
    expect(onRenameFrame).toHaveBeenCalledWith("f1", "Resumen");
    expect(onRenameEnd).toHaveBeenCalled();
  });

  it("cancels on Escape without renaming", async () => {
    const user = userEvent.setup();
    const { onRenameFrame, onRenameEnd } = setup("f1");
    await user.keyboard("x{Escape}");
    expect(onRenameFrame).not.toHaveBeenCalled();
    expect(onRenameEnd).toHaveBeenCalled();
  });
});
