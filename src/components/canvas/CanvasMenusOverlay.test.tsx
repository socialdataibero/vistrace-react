import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { t } from "@/i18n";
import { CONTEXT_MENU_NODE_GROUPS } from "@/lib/nodeConfig";
import type { ContextMenuItem } from "@/lib/contextMenu";
import CanvasMenusOverlay from "./CanvasMenusOverlay";

const items: ContextMenuItem[] = [
  { type: "item", label: "Duplicar paso", onSelect: vi.fn() },
  { type: "item", label: "Eliminar paso", onSelect: vi.fn() },
];

function overlay(props: Partial<React.ComponentProps<typeof CanvasMenusOverlay>>, onCloseMenus = vi.fn()) {
  return (
    <CanvasMenusOverlay
      canvasContextMenu={null}
      nodeContextMenu={null}
      frameContextMenu={null}
      nodeContextMenuTitle={t("canvas.contextMenu.nodeTitle")}
      nodeContextMenuItems={items}
      frameContextMenuTitle={t("canvas.contextMenu.frameTitle")}
      frameContextMenuItems={[]}
      nodeGroups={CONTEXT_MENU_NODE_GROUPS}
      onAddNode={vi.fn()}
      onCloseMenus={onCloseMenus}
      {...props}
    />
  );
}

describe("CanvasMenusOverlay", () => {
  it("closes the step menu on Escape and returns focus to where it was", async () => {
    const user = userEvent.setup();
    const onCloseMenus = vi.fn();
    const opener = document.createElement("button");
    document.body.appendChild(opener);
    opener.focus();

    const { rerender } = render(overlay({ nodeContextMenu: { x: 10, y: 10 } }, onCloseMenus));
    const menu = screen.getByRole("menu", { name: t("canvas.contextMenu.nodeTitle") });
    expect(screen.getAllByRole("menuitem")[0]).toHaveFocus();
    expect(menu.textContent).not.toMatch(/cancelar|cerrar/i);

    await user.keyboard("{Escape}");
    expect(onCloseMenus).toHaveBeenCalled();
    rerender(overlay({}, onCloseMenus));
    await act(async () => {});
    expect(opener).toHaveFocus();
  });

  it("returns focus after choosing an item of the add-step menu", async () => {
    const user = userEvent.setup();
    const onCloseMenus = vi.fn();
    const opener = document.createElement("button");
    document.body.appendChild(opener);
    opener.focus();

    const { rerender } = render(
      overlay({ canvasContextMenu: { x: 0, y: 0, canvasX: 0, canvasY: 0 } }, onCloseMenus)
    );
    await user.keyboard("{Enter}");
    expect(onCloseMenus).toHaveBeenCalled();
    rerender(overlay({}, onCloseMenus));
    await act(async () => {});
    expect(opener).toHaveFocus();
  });

  it("shows the connection menu at the pointer and closes it on Escape, returning focus", async () => {
    const user = userEvent.setup();
    const onCloseMenus = vi.fn();
    const onRemove = vi.fn();
    const opener = document.createElement("button");
    document.body.appendChild(opener);
    opener.focus();

    const { rerender } = render(
      overlay(
        {
          edgeContextMenu: { x: 30, y: 40 },
          edgeContextMenuTitle: "Conexión de «a» a «b»",
          edgeContextMenuItems: [{ type: "item", label: t("canvas.contextMenu.removeEdge"), onSelect: onRemove }],
        },
        onCloseMenus
      )
    );
    const menu = screen.getByRole("menu", { name: "Conexión de «a» a «b»" });
    expect(menu.style.left).toBe("30px");
    expect(menu.style.top).toBe("40px");
    expect(screen.getByRole("menuitem", { name: t("canvas.contextMenu.removeEdge") })).toHaveFocus();

    await user.keyboard("{Escape}");
    expect(onCloseMenus).toHaveBeenCalled();
    rerender(overlay({}, onCloseMenus));
    await act(async () => {});
    expect(opener).toHaveFocus();
    expect(onRemove).not.toHaveBeenCalled();
  });
});
