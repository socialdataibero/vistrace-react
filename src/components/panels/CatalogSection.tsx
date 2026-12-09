"use client";

import React, { useEffect, useId, useState } from "react";
import { LuChevronDown, LuChevronRight, LuLoaderCircle, LuMap, LuPlus, LuTable2 } from "react-icons/lu";
import { dataStoreApi, useDataStore } from "@/stores/dataStore";
import { useCatalogManifest } from "@/hooks/useCatalogManifest";
import {
  CatalogDownloadError,
  catalogEntryKind,
  filterCatalogEntries,
  findLoadedCatalogTable,
  loadCatalogEntryOnce,
  type CatalogEntry,
} from "@/lib/catalogoDatos";
import { t, tp } from "@/i18n";
import { humanizeError } from "@/lib/errorMessages";
import Dialog from "@/components/ui/Dialog";

/** The catalog's «Geo» badge: one definition (same classes as the «Geo» badge of DataPanel's table rows). */
export const CATALOG_GEO_BADGE_CLASS =
  "flex-shrink-0 rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-emerald-800";

interface Props {
  onAddFromNode: (tableName: string) => void;
  defaultOpen: boolean;
  search: string;
}

interface DialogState {
  title: string;
  message: string;
}

/** Spanish user text for an unknown failure: the humanized title plus its hint. */
function describeError(err: unknown): string {
  const { title, hint } = humanizeError(err);
  return hint ? `${title} ${hint}` : title;
}

export default function CatalogSection({ onAddFromNode, defaultOpen, search }: Props) {
  const tables = useDataStore((s) => s.tables);
  const uploadFile = useDataStore((s) => s.uploadFile);
  const refreshTables = useDataStore((s) => s.refreshTables);
  const catalog = useCatalogManifest();
  const [open, setOpen] = useState(defaultOpen);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [dialog, setDialog] = useState<DialogState | null>(null);
  const uid = useId();
  const headingId = `${uid}-heading`;
  const bodyId = `${uid}-body`;

  useEffect(() => {
    if (search.trim() !== "") setOpen(true);
  }, [search]);

  const handleAdd = async (entry: CatalogEntry) => {
    if (busyId !== null) return; // aria-disabled does not block clicks
    setBusyId(entry.id);
    try {
      const result = await loadCatalogEntryOnce(entry, {
        getTables: () => dataStoreApi.getState().tables,
        uploadFile,
        refreshTables,
      });
      onAddFromNode(result.table.name); // CanvasApp.handleAddFromNode: adds, selects, announces and runs the step
    } catch (err) {
      setDialog({
        title: t("sidebar.data.catalog.errors.addTitle", { name: entry.nombre }),
        message:
          err instanceof CatalogDownloadError
            ? err.status === 0
              ? t("sidebar.data.catalog.errors.network")
              : t("sidebar.data.catalog.errors.download", { status: err.status })
            : describeError(err),
      });
    } finally {
      setBusyId(null);
    }
  };

  const busyName =
    busyId !== null && catalog.status === "ready"
      ? (catalog.manifest.entradas.find((entry) => entry.id === busyId)?.nombre ?? null)
      : null;

  const renderEntry = (entry: CatalogEntry) => {
    const loaded = findLoadedCatalogTable(entry, tables);
    const busy = busyId === entry.id;
    const kind = catalogEntryKind(entry);
    const Icon = entry.geometria ? LuMap : LuTable2;
    return (
      <li
        key={entry.id}
        data-catalogo-id={entry.id}
        className="rounded-lg border border-border-strong bg-surface px-2 py-1.5"
      >
        <div className="flex items-center gap-1.5">
          <Icon className="h-3.5 w-3.5 flex-shrink-0 text-ink-muted" aria-hidden="true" />
          <span className="min-w-0 flex-1 break-words text-xs font-medium text-ink">{entry.nombre}</span>
        </div>
        {/* The badges go on their own line: next to the name they left it a few letters wide. */}
        <div className="flex flex-wrap items-center gap-1.5">
          {entry.geometria && (
            <span data-catalogo-geo="" className={CATALOG_GEO_BADGE_CLASS}>
              {t("sidebar.data.row.geoBadge")}
            </span>
          )}
          <span
            data-catalogo-etiqueta={kind}
            className="flex-shrink-0 rounded bg-surface-subtle px-1.5 py-0.5 text-[10px] text-ink-muted"
          >
            {t(`sidebar.data.catalog.${kind === "geometria" ? "referenceTag" : kind === "concepto" ? "conceptTag" : "sampleTag"}`)}
          </span>
        </div>
        <p className="line-clamp-2 text-[11px] leading-4 text-ink-muted">{entry.descripcion}</p>
        <p className="text-[10px] text-ink-muted">{tp("sidebar.data.catalog.meta", entry.filas, { clave: entry.clave })}</p>
        {entry.origenGeometria !== null && (
          <p className="text-[10px] text-ink-muted">
            {t("sidebar.data.catalog.geometryOrigin", { origin: entry.origenGeometria })}
          </p>
        )}
        {loaded !== null && (
          <p className="text-[10px] text-ink-muted">{t("sidebar.data.catalog.loadedAs", { table: loaded.name })}</p>
        )}
        <button
          type="button"
          aria-label={t("sidebar.data.catalog.addLabel", { name: entry.nombre })}
          aria-busy={busy}
          aria-disabled={busyId !== null || undefined}
          onClick={() => void handleAdd(entry)}
          className="mt-1 inline-flex h-6 items-center gap-1 rounded-md bg-accent-strong px-2 text-[11px] font-medium text-white hover:bg-accent-strong-hover aria-disabled:opacity-50"
        >
          {busy ? (
            <>
              <LuLoaderCircle className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              {t("sidebar.data.catalog.adding")}
            </>
          ) : (
            <>
              <LuPlus className="h-3.5 w-3.5" aria-hidden="true" />
              {t("sidebar.data.catalog.add")}
            </>
          )}
        </button>
      </li>
    );
  };

  const renderBody = () => {
    if (catalog.status === "loading") {
      return <p className="text-[11px] text-ink-muted">{t("sidebar.data.catalog.loading")}</p>;
    }
    if (catalog.status === "error") {
      return (
        <>
          <p role="alert" className="text-[11px] text-danger-ink">
            {t("sidebar.data.catalog.loadError")}
          </p>
          <button
            type="button"
            onClick={catalog.retry}
            className="text-[11px] font-medium text-accent-ink hover:underline"
          >
            {t("sidebar.data.catalog.retry")}
          </button>
        </>
      );
    }
    const visible = filterCatalogEntries(catalog.manifest.entradas, search);
    if (visible.length === 0) {
      return (
        <p className="text-[11px] text-ink-muted">
          {t("sidebar.data.catalog.noResults", { query: search.trim() })}
        </p>
      );
    }
    return <ul className="space-y-1">{visible.map(renderEntry)}</ul>;
  };

  return (
    <section aria-labelledby={headingId} className="border-t border-border-strong px-2 py-2">
      <h3 id={headingId} className="text-xs font-semibold text-ink">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={open ? bodyId : undefined}
          onClick={() => setOpen((value) => !value)}
          className="flex items-center gap-1.5 rounded px-1 py-1 text-left"
        >
          {open ? (
            <LuChevronDown className="h-3 w-3 text-ink-muted" aria-hidden="true" />
          ) : (
            <LuChevronRight className="h-3 w-3 text-ink-muted" aria-hidden="true" />
          )}
          {t("sidebar.data.catalog.heading")}
        </button>
      </h3>
      {open && (
        <div id={bodyId} className="space-y-1.5">
          <p className="text-[11px] text-ink-muted">{t("sidebar.data.catalog.intro")}</p>
          {renderBody()}
        </div>
      )}
      <span role="status" className="sr-only">
        {busyName ? t("sidebar.data.catalog.addingStatus", { name: busyName }) : ""}
      </span>
      {dialog && (
        <Dialog
          open
          title={dialog.title}
          message={dialog.message}
          type="error"
          confirmLabel={t("common.actions.accept")}
          onClose={() => setDialog(null)}
        />
      )}
    </section>
  );
}
