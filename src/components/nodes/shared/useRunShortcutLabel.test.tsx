import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { useRunShortcutLabel } from "./useRunShortcutLabel";

function Label() {
  return <span data-testid="label">{useRunShortcutLabel()}</span>;
}

describe("useRunShortcutLabel", () => {
  afterEach(() => vi.restoreAllMocks());

  it("says Ctrl+Intro outside Mac", () => {
    vi.spyOn(navigator, "platform", "get").mockReturnValue("Win32");
    render(<Label />);
    expect(screen.getByTestId("label")).toHaveTextContent("Ctrl+Intro");
  });

  it("uses the Mac symbols on Mac", () => {
    vi.spyOn(navigator, "platform", "get").mockReturnValue("MacIntel");
    render(<Label />);
    expect(screen.getByTestId("label")).toHaveTextContent("⌘↩");
  });
});
