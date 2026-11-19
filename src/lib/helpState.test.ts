import { act, renderHook } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { closeHelp, openHelp, useHelpStore } from "./helpState";

afterEach(() => act(() => closeHelp()));

it("opens the help on the requested tab and closes it", () => {
  const { result } = renderHook(() => useHelpStore((state) => state));
  expect(result.current.open).toBe(false);

  act(() => openHelp("atajos"));
  expect(result.current).toEqual({ open: true, tab: "atajos" });

  act(() => closeHelp());
  expect(result.current.open).toBe(false);
  expect(result.current.tab).toBe("atajos");

  act(() => openHelp());
  expect(result.current).toEqual({ open: true, tab: "primeros-pasos" });
});
