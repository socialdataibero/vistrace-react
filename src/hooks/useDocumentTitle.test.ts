import { createElement, type ReactNode } from "react";
import { act, render, renderHook } from "@testing-library/react";
import { beforeEach, expect, it } from "vitest";
import { useDocumentTitle } from "./useDocumentTitle";

/** MutationObserver callbacks run as microtasks. */
const flushObserver = () => act(async () => {});

function Titled({ title, children }: { title: string; children?: ReactNode }) {
  useDocumentTitle(title);
  return children ?? null;
}

beforeEach(() => {
  document.title = "vistrace";
});

it("sets the tab title and restores the previous one on unmount", () => {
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

it("re-applies the title when something overwrites it after the effect ran", async () => {
  const { unmount } = renderHook(() => useDocumentTitle("Iniciar sesión"));
  expect(document.title).toBe("Iniciar sesión — vistrace");

  // Late writer through the setter (e.g. the framework committing its metadata).
  document.title = "vistrace";
  await flushObserver();
  expect(document.title).toBe("Iniciar sesión — vistrace");

  // Late writer that replaces the <title> element itself.
  document.head.querySelectorAll("title").forEach((element) => element.remove());
  const replacement = document.createElement("title");
  replacement.textContent = "vistrace";
  document.head.appendChild(replacement);
  await flushObserver();
  expect(document.title).toBe("Iniciar sesión — vistrace");

  unmount();
  expect(document.title).toBe("vistrace");
  // Once nothing is mounted, other writers are no longer overridden.
  document.title = "Otra página";
  await flushObserver();
  expect(document.title).toBe("Otra página");
});

it("keeps the outer title when a nested instance unmounts", async () => {
  const { rerender, unmount } = render(createElement(Titled, { title: "Iniciar sesión" }));
  expect(document.title).toBe("Iniciar sesión — vistrace");

  rerender(createElement(Titled, { title: "Iniciar sesión" }, createElement(Titled, { title: "Crear cuenta" })));
  expect(document.title).toBe("Crear cuenta — vistrace");

  rerender(createElement(Titled, { title: "Iniciar sesión" }));
  expect(document.title).toBe("Iniciar sesión — vistrace");
  await flushObserver();
  expect(document.title).toBe("Iniciar sesión — vistrace");

  unmount();
  expect(document.title).toBe("vistrace");
});

it("re-applies the outer title, not a stale one, when the inner instance unmounts (login → crear cuenta → volver)", () => {
  const login = (children?: ReactNode, title = "Iniciar sesión") => createElement(Titled, { title }, children);
  const { rerender, unmount } = render(login());
  // The framework overwrites the title before the inner page mounts (nothing flushed in between).
  document.title = "vistrace";
  rerender(login(createElement(Titled, { title: "Crear cuenta" })));
  expect(document.title).toBe("Crear cuenta — vistrace");

  // The outer title changes while the inner one is shown; unmounting the inner one shows the current value.
  rerender(login(createElement(Titled, { title: "Crear cuenta" }), "Entrar"));
  rerender(login(undefined, "Entrar"));
  expect(document.title).toBe("Entrar — vistrace");

  unmount();
  expect(document.title).toBe("vistrace");
});

it("lets the inner title win when parent and child mount together, and updates entries in place", () => {
  const { rerender, unmount } = render(
    createElement(Titled, { title: "Análisis" }, createElement(Titled, { title: "Detalle" })),
  );
  expect(document.title).toBe("Detalle — vistrace");

  // The outer value changes while the inner one is still mounted: the inner one keeps winning.
  rerender(createElement(Titled, { title: "Ventas" }, createElement(Titled, { title: "Detalle" })));
  expect(document.title).toBe("Detalle — vistrace");

  rerender(createElement(Titled, { title: "Ventas" }));
  expect(document.title).toBe("Ventas — vistrace");

  unmount();
  expect(document.title).toBe("vistrace");
});
