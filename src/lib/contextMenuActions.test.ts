import { describe, expect, it, vi } from "vitest";
import { t } from "@/i18n";
import { buildFrameContextMenuItems, buildNodeContextMenuItems, buildNodeOptionsMenuItems } from "./contextMenuActions";
import { getFrameMenuTitle, getMenuTitle } from "./contextMenuLabels";

const labels = (items: ReturnType<typeof buildNodeContextMenuItems>) =>
  items.flatMap((item) => (item.type === "item" ? [item] : []));

describe("context menu items", () => {
  const noop = vi.fn();

  it("uses Spanish labels and only real shortcut hints in the step menu", () => {
    const items = labels(
      buildNodeContextMenuItems({
        scope: "node",
        onDuplicate: noop,
        onCopy: noop,
        onMakeChart: noop,
        onViewTable: noop,
        onCopyLink: noop,
        onCopyPresentationLink: noop,
        onCreateFrame: noop,
        onDelete: noop,
      })
    );
    expect(items.map((item) => item.label)).toEqual([
      t("canvas.contextMenu.duplicateNode"),
      t("canvas.contextMenu.copyNode"),
      t("nodeTypes.types.chart.label"),
      t("nodeTypes.types.table.label"),
      t("canvas.contextMenu.linkNode"),
      t("canvas.contextMenu.presentationLinkNode"),
      t("canvas.contextMenu.createFrameNode"),
      t("canvas.contextMenu.deleteNode"),
    ]);
    const hints = items.map((item) => item.shortcut).filter(Boolean);
    expect(hints).toHaveLength(3);
    expect(hints.join(" ")).not.toMatch(/K/);
    expect(items.find((item) => item.label === t("nodeTypes.types.chart.label"))?.shortcut).toBeUndefined();
  });

  it("names the selection, step and frame menus in Spanish", () => {
    expect(getMenuTitle("node")).toBe(t("canvas.contextMenu.nodeTitle"));
    expect(getMenuTitle("selection")).toBe(t("canvas.contextMenu.selectionTitle"));
    expect(getFrameMenuTitle()).toBe(t("canvas.contextMenu.frameTitle"));
    const options = labels(buildNodeOptionsMenuItems({ scope: "selection", onCopy: noop, onDuplicate: noop, onDelete: noop }));
    expect(options.map((item) => item.label)).toEqual([
      t("canvas.contextMenu.copySelection"),
      t("canvas.contextMenu.duplicateSelection"),
      t("canvas.contextMenu.deleteSelection"),
    ]);
    const frame = labels(
      buildFrameContextMenuItems({ onRename: noop, onCopyLink: noop, onCopyPresentationLink: noop, onDelete: noop })
    );
    expect(frame.map((item) => item.label)).toEqual([
      t("canvas.contextMenu.renameFrame"),
      t("canvas.contextMenu.copyFrameLink"),
      t("canvas.contextMenu.copyFramePresentationLink"),
      t("canvas.contextMenu.deleteFrame"),
    ]);
  });
});
