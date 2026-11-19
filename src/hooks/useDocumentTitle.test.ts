import { renderHook } from "@testing-library/react";
import { expect, it } from "vitest";
import { useDocumentTitle } from "./useDocumentTitle";

it("sets the tab title and restores the previous one on unmount", () => {
  document.title = "vistrace";
  const { rerender, unmount } = renderHook(({ title }) => useDocumentTitle(title), {
    initialProps: { title: "prueba 2" as string | null },
  });
  expect(document.title).toBe("prueba 2 — vistrace");

  rerender({ title: "" });
  expect(document.title).toBe("vistrace");

  rerender({ title: "Ventas" });
  expect(document.title).toBe("Ventas — vistrace");

  unmount();
  expect(document.title).toBe("vistrace");
});
