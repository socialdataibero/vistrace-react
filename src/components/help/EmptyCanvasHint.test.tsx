import { afterEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import EmptyCanvasHint from "./EmptyCanvasHint";
import { closeHelp, useHelpStore } from "@/lib/helpState";
import { renderHook } from "@testing-library/react";
import { t } from "@/i18n";

afterEach(() => act(() => closeHelp()));

describe("EmptyCanvasHint", () => {
  it("is a named region whose wrapper lets pointer events through", () => {
    const { container } = render(<EmptyCanvasHint onOpenData={vi.fn()} onAddSource={vi.fn()} dataPanelOpen={false} />);
    const region = screen.getByRole("region", { name: t("help.emptyHint.title") });
    expect(region).toHaveClass("pointer-events-auto");
    expect(container.firstElementChild).toHaveClass("pointer-events-none");
  });

  it("calls the handlers and offers the data button only while the panel is closed", () => {
    const onOpenData = vi.fn();
    const onAddSource = vi.fn();
    const { rerender } = render(<EmptyCanvasHint onOpenData={onOpenData} onAddSource={onAddSource} dataPanelOpen={false} />);
    fireEvent.click(screen.getByRole("button", { name: t("help.emptyHint.openData") }));
    fireEvent.click(screen.getByRole("button", { name: t("help.emptyHint.addSource") }));
    expect(onOpenData).toHaveBeenCalledTimes(1);
    expect(onAddSource).toHaveBeenCalledTimes(1);

    rerender(<EmptyCanvasHint onOpenData={onOpenData} onAddSource={onAddSource} dataPanelOpen />);
    expect(screen.queryByRole("button", { name: t("help.emptyHint.openData") })).not.toBeInTheDocument();
  });

  it("'Ver primeros pasos' opens the help", () => {
    render(<EmptyCanvasHint onOpenData={vi.fn()} onAddSource={vi.fn()} dataPanelOpen />);
    const { result } = renderHook(() => useHelpStore((s) => s));
    fireEvent.click(screen.getByRole("button", { name: t("help.emptyHint.seeGuide") }));
    expect(result.current).toEqual({ open: true, tab: "primeros-pasos" });
  });
});
