"use client";

import { useEffect, useSyncExternalStore } from "react";
import { fetchCatalogManifest, type CatalogManifest } from "@/lib/catalogoDatos";

export type CatalogManifestState =
  | { status: "loading" }
  | { status: "ready"; manifest: CatalogManifest }
  | { status: "error" };

// Module-level state shared by every user of the hook: one request serves the panel and every «Fuente de datos» step.
let pending: Promise<CatalogManifest> | null = null;
let current: CatalogManifestState = { status: "loading" };
const subscribers = new Set<(s: CatalogManifestState) => void>();

function notify(): void {
  for (const subscriber of subscribers) subscriber(current);
}

function start(): void {
  current = { status: "loading" };
  notify();
  const request = fetchCatalogManifest();
  pending = request;
  request.then(
    (manifest) => {
      if (pending !== request) return; // superseded by a later retry() or a reset
      current = { status: "ready", manifest };
      notify();
    },
    (error: unknown) => {
      if (pending !== request) return;
      console.warn("[catalogo] no se pudo cargar el manifiesto del catálogo", error);
      current = { status: "error" };
      pending = null;
      notify();
    },
  );
}

function subscribe(onChange: (s: CatalogManifestState) => void): () => void {
  subscribers.add(onChange);
  return () => {
    subscribers.delete(onChange);
  };
}

const getSnapshot = (): CatalogManifestState => current;

function retry(): void {
  start();
}

export function useCatalogManifest(): CatalogManifestState & { retry: () => void } {
  const state = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  useEffect(() => {
    if (current.status === "loading" && pending === null) start();
  }, []);
  return { ...state, retry };
}

/** Tests only. */
export function resetCatalogManifestCache(): void {
  pending = null;
  current = { status: "loading" };
  subscribers.clear();
}
