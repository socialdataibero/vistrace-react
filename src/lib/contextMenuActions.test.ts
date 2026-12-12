import { describe, expect, it, vi } from "vitest";
import { t } from "@/i18n";
import {
  buildEdgeContextMenuItems,
  buildFrameContextMenuItems,
  buildNodeContextMenuItems,
  buildNodeOptionsMenuItems,
} from "./contextMenuActions";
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

  describe("connections", () => {
    const base = {
      onDuplicate: noop,
      onCopy: noop,
      onMakeChart: noop,
      onViewTable: noop,
      onCopyLink: noop,
      onCopyPresentationLink: noop,
      onCreateFrame: noop,
      onDelete: noop,
    };

    it("the step menu gets one «Quitar conexión desde…» item per incoming connection, before «Eliminar»", () => {
      const first = vi.fn();
      const second = vi.fn();
      const items = labels(
        buildNodeContextMenuItems({
          ...base,
          scope: "node",
          incomingConnections: [
            { fromName: "tabla_a", onRemove: first },
            { fromName: "tabla_b", onRemove: second },
          ],
        })
      );
      const names = items.map((item) => item.label);
      expect(names.slice(-3)).toEqual([
        t("canvas.contextMenu.removeIncomingEdge", { from: "tabla_a" }),
        t("canvas.contextMenu.removeIncomingEdge", { from: "tabla_b" }),
        t("canvas.contextMenu.deleteNode"),
      ]);
      items[names.length - 2].onSelect();
      expect(second).toHaveBeenCalledTimes(1);
      expect(first).not.toHaveBeenCalled();
    });

    it("has none without incoming connections or for a multi-step selection", () => {
      const none = labels(buildNodeContextMenuItems({ ...base, scope: "node" }));
      const selection = labels(
        buildNodeContextMenuItems({
          ...base,
          scope: "selection",
          incomingConnections: [{ fromName: "tabla_a", onRemove: noop }],
        })
      );
      for (const items of [none, selection]) {
        expect(items.some((item) => item.label.startsWith("Quitar conexión"))).toBe(false);
      }
    });

    it("lists the outgoing connections after the incoming ones, naming the input of a step with two, only for one step", () => {
      const toB = vi.fn();
      const connections = {
        incomingConnections: [{ fromName: "tabla_a", onRemove: noop }],
        outgoingConnections: [
          { toName: "tabla_b", onRemove: toB },
          { toName: "unión_c", inputNumber: 2, onRemove: noop },
        ],
      };
      const items = labels(buildNodeContextMenuItems({ ...base, scope: "node", ...connections }));
      const names = items.map((item) => item.label);
      expect(names.slice(-4)).toEqual([
        t("canvas.contextMenu.removeIncomingEdge", { from: "tabla_a" }),
        t("canvas.contextMenu.removeOutgoingEdge", { to: "tabla_b" }),
        t("canvas.contextMenu.removeOutgoingEdgeInput", { to: "unión_c", n: 2 }),
        t("canvas.contextMenu.deleteNode"),
      ]);
      items[names.length - 3].onSelect();
      expect(toB).toHaveBeenCalledTimes(1);
      const selection = labels(buildNodeContextMenuItems({ ...base, scope: "selection", ...connections }));
      expect(selection.some((item) => item.label.startsWith("Quitar conexión"))).toBe(false);
    });

    it("puts «Conectar con…» first among the connection items, only for one step and only when it can open", () => {
      const onConnect = vi.fn();
      const connections = { onConnect, incomingConnections: [{ fromName: "tabla_a", onRemove: noop }] };
      const items = labels(buildNodeContextMenuItems({ ...base, scope: "node", ...connections }));
      const names = items.map((item) => item.label);
      expect(names.slice(-3)).toEqual([
        t("canvas.contextMenu.connectTo"),
        t("canvas.contextMenu.removeIncomingEdge", { from: "tabla_a" }),
        t("canvas.contextMenu.deleteNode"),
      ]);
      items[names.length - 3].onSelect();
      expect(onConnect).toHaveBeenCalledTimes(1);
      const without = labels(buildNodeContextMenuItems({ ...base, scope: "node" })).map((item) => item.label);
      const selection = labels(buildNodeContextMenuItems({ ...base, scope: "selection", ...connections })).map((item) => item.label);
      expect(without).not.toContain(t("canvas.contextMenu.connectTo"));
      expect(selection).not.toContain(t("canvas.contextMenu.connectTo"));
    });

    it("the connection menu has the single item «Quitar conexión» with the Supr hint", () => {
      const onRemove = vi.fn();
      const items = labels(buildEdgeContextMenuItems({ onRemove }));
      expect(items).toHaveLength(1);
      expect(items[0].label).toBe(t("canvas.contextMenu.removeEdge"));
      expect(items[0].shortcut).toBe(t("canvas.keys.delete"));
      items[0].onSelect();
      expect(onRemove).toHaveBeenCalledTimes(1);
    });
  });
});
