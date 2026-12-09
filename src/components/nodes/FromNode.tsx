"use client";

import React, { useEffect, useId, useRef, useState } from "react";
import { LuLoaderCircle, LuPlus } from "react-icons/lu";
import { tp, t } from "@/i18n";
import { DAGNode } from "@/engine/types";
import { FromConfig } from "@/types/nodes";
import { useDagStore } from "@/stores/dagStore";
import { dataStoreApi, useDataStore } from "@/stores/dataStore";
import { useCatalogManifest } from "@/hooks/useCatalogManifest";
import { catalogEntriesNotLoaded, findCatalogEntryForTable, loadCatalogEntryOnce } from "@/lib/catalogoDatos";
import { INITIAL_TABLE_VISIBLE_ROWS } from "@/lib/canvasLayout";
import TablePreview from "./shared/TablePreview";

/** Prefix of the catalog options' values (table names can never contain `:`: the server maps it to `_`). */
const CATALOG_OPTION_PREFIX = "catalogo:";

interface Props {
  node: DAGNode;
  expandTablePreview?: boolean;
}

export default function FromNodeBody({ node, expandTablePreview = false }: Props) {
  const config = node.config as FromConfig;
  const tables = useDataStore((s) => s.tables);
  const uploadFile = useDataStore((s) => s.uploadFile);
  const refreshTables = useDataStore((s) => s.refreshTables);
  const updateNodeConfig = useDagStore((s) => s.updateNodeConfig);
  const catalog = useCatalogManifest();
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [catalogState, setCatalogState] = useState<{ id: string; status: "loading" | "error" } | null>(null);

  const selectId = useId();
  const selectRef = useRef<HTMLSelectElement>(null);
  // True while the «Cargar del catálogo» button holds focus (a removed element fires no reliable blur).
  const loadButtonFocused = useRef(false);

  const manifest = catalog.status === "ready" ? catalog.manifest : null;
  const notLoaded = manifest ? catalogEntriesNotLoaded(manifest, tables) : [];
  // If the entry gets loaded elsewhere (e.g. from the panel), it leaves the group and the pending state vanishes.
  const pending = notLoaded.find((e) => e.id === pendingId) ?? null;
  const loading = catalogState?.status === "loading";
  // The entry whose load failed; its alert stays even if the entry left the group (the server created the table
  // although the upload answered with an error, and the refresh brought it in).
  const failedEntry =
    catalogState?.status === "error" && manifest
      ? (manifest.entradas.find((e) => e.id === catalogState.id) ?? null)
      : null;

  // A pending entry that is now loaded (its table is in the account) is dropped for good once no load is running,
  // so it does not come back by itself if that table is deleted later. The step's table does not change.
  const pendingLoadedElsewhere =
    pendingId !== null && manifest !== null && pending === null && manifest.entradas.some((e) => e.id === pendingId);
  // Adjusted during render (React's pattern for state derived from props), not in an effect.
  if (pendingLoadedElsewhere && !loading) setPendingId(null);

  // When the pending block goes away (loaded here or elsewhere) while its button had focus, focus would fall to
  // <body>: move it to the table select instead.
  useEffect(() => {
    if (pending !== null || !loadButtonFocused.current) return;
    loadButtonFocused.current = false;
    const active = document.activeElement;
    if (active === null || active === document.body) selectRef.current?.focus();
  }, [pending]);

  const handleTableChange = (value: string) => {
    if (catalogState?.status === "loading") return; // ignored; the controlled select snaps back
    if (value.startsWith(CATALOG_OPTION_PREFIX)) {
      // Choosing a catalog entry only marks it as pending: arrow keys on a closed select fire change at every step.
      setPendingId(value.slice(CATALOG_OPTION_PREFIX.length));
      setCatalogState(null);
      return;
    }
    setPendingId(null);
    setCatalogState(null);
    updateNodeConfig(node.id, { tableName: value, filters: [] } as Partial<FromConfig>);
  };

  const handleLoadPending = async () => {
    if (!pending || catalogState?.status === "loading") return;
    const id = pending.id;
    setCatalogState({ id, status: "loading" });
    try {
      const result = await loadCatalogEntryOnce(pending, {
        getTables: () => dataStoreApi.getState().tables,
        uploadFile,
        refreshTables,
      });
      updateNodeConfig(node.id, { tableName: result.table.name, filters: [] } as Partial<FromConfig>);
      setPendingId(null);
      setCatalogState(null);
    } catch {
      setCatalogState({ id, status: "error" });
    }
  };

  return (
    <div className={`flex min-h-0 flex-col gap-2 no-drag ${expandTablePreview ? "h-full" : ""}`}>
      {/* Table selector */}
      <div className="flex-shrink-0">
        <label htmlFor={selectId} className="text-[10px] font-medium text-ink-muted uppercase">{t("nodes.from.sourceTable")}</label>
        <select
          id={selectId}
          ref={selectRef}
          value={pending ? CATALOG_OPTION_PREFIX + pending.id : (config.tableName || "")}
          onChange={(e) => handleTableChange(e.target.value)}
          aria-busy={loading || undefined}
          className="mt-0.5 w-full rounded-md border border-border-strong bg-white px-2 py-1.5 text-xs"
        >
          <option value="">{t("nodes.from.selectTable")}</option>
          {tables.map((table) => {
            const entry = manifest ? findCatalogEntryForTable(manifest, table) : null;
            return (
              <option key={table.name} value={table.name}>
                {entry ? t("nodes.from.catalogTableOption", { table: table.name, name: entry.nombre }) : table.name}
              </option>
            );
          })}
          {notLoaded.length > 0 && (
            <optgroup label={t("nodes.from.catalogGroup")}>
              {notLoaded.map((entry) => (
                <option key={entry.id} value={CATALOG_OPTION_PREFIX + entry.id}>
                  {entry.nombre}
                </option>
              ))}
            </optgroup>
          )}
        </select>
        {pending && (
          <>
            <p className="mt-1 text-[10px] text-ink-muted">{t("nodes.from.catalogPending", { name: pending.nombre })}</p>
            <button
              type="button"
              aria-label={t("nodes.from.catalogLoadLabel", { name: pending.nombre })}
              aria-disabled={loading || undefined}
              aria-busy={loading}
              onClick={() => void handleLoadPending()}
              onFocus={() => {
                loadButtonFocused.current = true;
              }}
              onBlur={(e) => {
                if (e.relatedTarget !== null) loadButtonFocused.current = false;
              }}
              className="mt-1 inline-flex h-6 items-center gap-1 rounded-md bg-accent-strong px-2 text-[11px] font-medium text-white hover:bg-accent-strong-hover aria-disabled:opacity-50"
            >
              {loading ? (
                <LuLoaderCircle className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <LuPlus className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              {t("nodes.from.catalogLoad")}
            </button>
            {loading && (
              <p role="status" className="mt-1 text-[10px] text-ink-muted">
                {t("nodes.from.catalogLoading", { name: pending.nombre })}
              </p>
            )}
          </>
        )}
        {failedEntry && (
          <p role="alert" className="mt-1 text-[10px] text-danger-ink">
            {t("nodes.from.catalogError", { name: failedEntry.nombre })}
          </p>
        )}
      </div>

      {/* Filters summary */}
      {config.filters && config.filters.length > 0 && (
        <div className="flex-shrink-0 rounded bg-indigo-50 px-2 py-1 text-[10px] text-indigo-700">
          {tp("nodes.from.filtersApplied", config.filters.length)}
        </div>
      )}

      {/* Results preview */}
      {node.result && (
        <TablePreview
          result={node.result}
          maxRows={expandTablePreview ? 20 : INITIAL_TABLE_VISIBLE_ROWS}
          fillAvailableHeight={expandTablePreview}
        />
      )}
    </div>
  );
}
