"use client";

import React, { useEffect, useId, useRef, useState } from "react";
import {
  LuChartColumnBig,
  LuChevronDown,
  LuChevronRight,
  LuFolderOpen,
  LuLoaderCircle,
  LuMap,
  LuPlus,
  LuTable2,
  LuUpload,
  LuX,
} from "react-icons/lu";
import { dataStoreApi, useDataStore } from "@/stores/dataStore";
import { useUIStore } from "@/stores/uiStore";
import { isSupported, loadDataFile } from "@/db/fileLoader";
import { cn, formatBytes } from "@/lib/utils";
import { t, tp } from "@/i18n";
import { humanizeError, joinSentences } from "@/lib/errorMessages";
import Dialog from "@/components/ui/Dialog";
import IconButton from "@/components/ui/IconButton";
import Tooltip from "@/components/ui/Tooltip";
import VisuallyHidden from "@/components/ui/VisuallyHidden";
import {
  JoinSuggestion,
  SuggestedMapFlow,
  hasGeometryColumn,
} from "@/lib/columnSemantics";
import type { ColumnInfo } from "@/types/nodes";
import type { DataTable } from "@/types/data";

const MAX_FILE_SIZE = 500 * 1024 * 1024; // 500 MB

interface Props {
  onAddFromNode: (tableName: string) => void;
  onCreateMapFlow: (tableName: string, suggestion?: SuggestedMapFlow) => void;
  className?: string;
}

interface DialogState {
  title: string;
  message: string;
  type?: "info" | "error" | "warning" | "confirm";
  onConfirm?: () => void;
}

// Visible on hover, on keyboard focus anywhere in the row, and always on touch screens.
const ROW_ACTION =
  "inline-flex h-6 min-w-6 flex-shrink-0 items-center justify-center gap-1 rounded px-1 text-white transition-opacity " +
  "opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100 " +
  "disabled:cursor-not-allowed disabled:opacity-50";

function ColTypeIcon({ type }: { type: string }) {
  if (/int|float|double|decimal|numeric|real|bigint/i.test(type))
    return <span aria-hidden="true" className="col-type-badge col-type-num">#</span>;
  if (/date|timestamp|time/i.test(type))
    return <span aria-hidden="true" className="col-type-badge col-type-date" style={{ fontSize: 7 }}>T</span>;
  if (/bool/i.test(type))
    return <span aria-hidden="true" className="col-type-badge col-type-bool">?</span>;
  return <span aria-hidden="true" className="col-type-badge col-type-str">T</span>;
}

function ColRoleBadge({ role }: { role: ColumnInfo["role"] }) {
  if (!role) return null;

  const palette =
    role === "geometry"
      ? "bg-emerald-100 text-emerald-800"
      : role === "join_key"
        ? "bg-amber-100 text-warning-ink"
        : "bg-sky-100 text-sky-800";

  return (
    <span className={`rounded px-1 py-0.5 text-[10px] font-semibold uppercase ${palette}`}>
      {t(`sidebar.data.roles.${role}`)}
    </span>
  );
}

function getJoinStrength(suggestion: JoinSuggestion): { label: string; className: string } {
  if (suggestion.sampleCoverage >= 0.9 || suggestion.sharedValueCount >= 12 || suggestion.score >= 70) {
    return { label: t("sidebar.data.suggestion.strength.strong"), className: "bg-emerald-100 text-emerald-800" };
  }
  if (suggestion.sampleCoverage >= 0.45 || suggestion.sharedValueCount >= 4 || suggestion.score >= 35) {
    return { label: t("sidebar.data.suggestion.strength.good"), className: "bg-sky-100 text-sky-800" };
  }
  return { label: t("sidebar.data.suggestion.strength.possible"), className: "bg-amber-100 text-warning-ink" };
}

/** Spanish user text for an unknown failure: the humanized title plus its hint. */
function describeError(err: unknown): string {
  const { title, hint } = humanizeError(err);
  return joinSentences(title, hint);
}

/** The server's "_1", "_2" suffix for a repeated name: it stays visible when the rest is clipped. */
const NAME_SUFFIX = /_\d{1,3}$/;

/** Table name that, when it does not fit, loses its middle and keeps the server suffix. Screen readers get the whole name. */
function TableName({ name }: { name: string }) {
  const tail = NAME_SUFFIX.exec(name)?.[0] ?? "";
  return (
    <>
      <VisuallyHidden>{name}</VisuallyHidden>
      <span aria-hidden="true" className="flex min-w-0 flex-1 overflow-hidden text-xs font-medium text-ink">
        <span className="truncate">{name.slice(0, name.length - tail.length)}</span>
        {tail && <span className="flex-shrink-0">{tail}</span>}
      </span>
    </>
  );
}

/** True when the server refused an upload for going over its per-minute limit (HTTP 429). */
function isRateLimited(err: unknown): boolean {
  const text = err instanceof Error ? err.message : String(err);
  return /^Error 429\b|Too Many Requests|ThrottlerException/i.test(text);
}

const MAX_LISTED_NAMES = 5;

/** File names for a notice: the first few, then "y N más". */
function listNames(files: File[]): string {
  const shown = files.slice(0, MAX_LISTED_NAMES).map((f) => f.name).join(", ");
  const rest = files.length - MAX_LISTED_NAMES;
  return rest > 0 ? `${shown} ${t("sidebar.data.errors.andMore", { count: rest })}` : shown;
}

/** One dialog for every problem of a batch: a single one as is, several under a common title. */
function joinProblems(problems: { type: DialogState["type"]; title: string; message: string }[]): DialogState {
  if (problems.length === 1) return problems[0];
  return {
    type: problems.some((p) => p.type === "error") ? "error" : "warning",
    title: t("sidebar.data.errors.severalTitle"),
    message: problems.map((p) => p.message).join(" "),
  };
}

/**
 * Uploads every file of a batch and then adds the tables that made it to the data store in ONE update, followed
 * by one request for map suggestions. The store's `uploadFile` changes the table list twice per file, and every
 * change of that list re-runs all the steps of the analysis: a large batch started dozens of full runs at once
 * (React's "Maximum update depth exceeded", and more queries than the server takes per minute).
 */
async function uploadBatch(files: File[]): Promise<PromiseSettledResult<DataTable>[]> {
  const results = await Promise.allSettled(files.map((file) => loadDataFile(file)));
  const uploaded = new Map<string, DataTable>();
  for (const result of results) {
    if (result.status === "fulfilled") uploaded.set(result.value.name, result.value);
  }
  if (uploaded.size > 0) {
    dataStoreApi.setState((state) => ({
      tables: [...state.tables.filter((table) => !uploaded.has(table.name)), ...uploaded.values()],
    }));
    void dataStoreApi.getState().refreshMapFlows();
  }
  return results;
}

export default function DataPanel({ onAddFromNode, onCreateMapFlow, className }: Props) {
  const tables = useDataStore((s) => s.tables);
  const uploadFile = useDataStore((s) => s.uploadFile);
  const deleteFile = useDataStore((s) => s.deleteFile);
  const dataPanelOpen = useUIStore((s) => s.dataPanelOpen);
  const toggleDataPanel = useUIStore((s) => s.toggleDataPanel);
  const [expandedTable, setExpandedTable] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [dialog, setDialog] = useState<DialogState | null>(null);
  // Where focus goes once a deleted row is gone: a table name (the neighbour) or null (the heading).
  const [focusAfterDelete, setFocusAfterDelete] = useState<{ table: string | null } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const toggleRefs = useRef(new Map<string, HTMLButtonElement>());
  const uid = useId();
  const searchId = `${uid}-search`;

  useEffect(() => {
    if (!focusAfterDelete) return;
    const target = focusAfterDelete.table ? toggleRefs.current.get(focusAfterDelete.table) : undefined;
    (target ?? headingRef.current)?.focus();
    setFocusAfterDelete(null);
  }, [focusAfterDelete, tables]);

  const processFiles = async (files: FileList | File[]) => {
    const inputFiles = Array.from(files);
    const tooBig = inputFiles.filter((f) => f.size > MAX_FILE_SIZE);
    const unsupported = inputFiles.filter((f) => !isSupported(f.name) && !tooBig.includes(f));
    const supported = inputFiles.filter((f) => isSupported(f.name) && f.size <= MAX_FILE_SIZE);

    const problems: { type: DialogState["type"]; title: string; message: string }[] = [];
    if (tooBig.length > 0) {
      problems.push({
        type: "error",
        title: t("sidebar.data.errors.tooBigTitle"),
        message: tp("sidebar.data.errors.tooBig", tooBig.length, { names: tooBig.map((f) => f.name).join(", ") }),
      });
    }
    if (unsupported.length > 0) {
      problems.push({
        type: "warning",
        title: t("sidebar.data.errors.unsupportedTitle"),
        message: tp("sidebar.data.errors.unsupported", unsupported.length, {
          names: unsupported.map((f) => f.name).join(", "),
        }),
      });
    }
    if (problems.length > 0) setDialog(joinProblems(problems));
    if (supported.length === 0) return;

    setUploading(true);
    try {
      const results = await uploadBatch(supported);
      const rateLimited: File[] = [];
      const otherReasons: string[] = [];
      let failedCount = 0;
      results.forEach((r, i) => {
        if (r.status !== "rejected") return;
        failedCount += 1;
        if (isRateLimited(r.reason)) rateLimited.push(supported[i]);
        else {
          const reason = describeError(r.reason);
          if (!otherReasons.includes(reason)) otherReasons.push(reason);
        }
      });
      if (failedCount > 0) {
        const message = [
          ...(rateLimited.length > 0
            ? [tp("sidebar.data.errors.rateLimited", rateLimited.length, { names: listNames(rateLimited) })]
            : []),
          ...otherReasons,
        ].join(" ");
        // Keep the earlier warnings (too big / unsupported) of the same batch visible.
        setDialog(
          joinProblems([...problems, { type: "error", title: tp("sidebar.data.errors.uploadTitle", failedCount), message }]),
        );
      }
    } finally {
      setUploading(false);
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    await processFiles(files);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const loadSampleData = async () => {
    setUploading(true);
    try {
      const res = await fetch("/sample_data.csv");
      if (!res.ok) throw new Error(t("sidebar.data.errors.sampleDownload", { status: res.status }));
      const blob = await res.blob();
      await uploadFile(new File([blob], "sample_data.csv", { type: "text/csv" }));
    } catch (err) {
      setDialog({
        type: "error",
        title: t("sidebar.data.errors.sampleTitle"),
        message: describeError(err),
      });
    }
    setUploading(false);
  };

  const requestDelete = (tableName: string) => {
    // Neighbour that receives focus when the row disappears: the next one, else the previous one.
    const index = filteredTables.findIndex((table) => table.name === tableName);
    const neighbour = filteredTables[index + 1] ?? filteredTables[index - 1] ?? null;
    setDialog({
      type: "confirm",
      title: t("sidebar.data.confirmDelete.title"),
      message: t("sidebar.data.confirmDelete.message", { table: tableName }),
      onConfirm: async () => {
        setDeleting(tableName);
        try {
          await deleteFile(tableName);
          setFocusAfterDelete({ table: neighbour?.name ?? null });
        } catch (err) {
          setDialog({
            type: "error",
            title: t("sidebar.data.errors.deleteTitle"),
            message: describeError(err),
          });
        } finally {
          setDeleting(null);
        }
      },
    });
  };

  const normalizedSearch = search.trim().toLowerCase();
  const filteredTables = tables.filter(
    (table) => !normalizedSearch || table.name.toLowerCase().includes(normalizedSearch),
  );

  return (
    <section
      aria-labelledby="vt-data-heading"
      className={cn("flex min-h-0 flex-col", className)}
      onDrop={async (e) => {
        e.preventDefault();
        e.stopPropagation();
        await processFiles(e.dataTransfer.files);
      }}
      onDragOver={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
    >
      {/* Header */}
      <div className="flex items-center gap-2 px-3 py-2">
        <h2 id="vt-data-heading" ref={headingRef} tabIndex={-1} className="text-xs font-semibold text-ink">
          {t("sidebar.data.heading")}
        </h2>
        <span className="text-[11px] text-ink-muted">{tp("common.counts.tables", tables.length)}</span>
        <div className="ml-auto flex items-center gap-1">
          <button
            type="button"
            onClick={() => {
              if (!uploading) fileInputRef.current?.click();
            }}
            aria-disabled={uploading || undefined}
            aria-busy={uploading}
            className="inline-flex h-6 items-center gap-1 rounded-md px-2 text-xs font-medium text-accent-ink transition-colors hover:bg-accent-soft aria-disabled:opacity-60"
          >
            {uploading ? (
              <LuLoaderCircle className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <LuUpload className="h-3.5 w-3.5" />
            )}
            {uploading ? t("sidebar.data.uploading") : t("sidebar.data.upload")}
          </button>
          <IconButton
            label={dataPanelOpen ? t("sidebar.data.hide") : t("sidebar.data.show")}
            size="sm"
            aria-expanded={dataPanelOpen}
            aria-controls={dataPanelOpen ? "vt-data-body" : undefined}
            onClick={toggleDataPanel}
            icon={dataPanelOpen ? LuChevronDown : LuChevronRight}
          />
        </div>
        <input
          ref={fileInputRef}
          type="file"
          className="hidden"
          tabIndex={-1}
          accept=".csv,.tsv,.json,.jsonl,.parquet,.geojson,.topojson"
          multiple
          onChange={handleFileChange}
        />
      </div>
      {uploading && (
        <span role="status" className="sr-only">
          {t("sidebar.data.uploadingStatus")}
        </span>
      )}

      {dataPanelOpen && (
        <div id="vt-data-body" className="min-h-0 flex-1 overflow-y-auto">
          {/* Search */}
          {tables.length > 0 && (
            <div className="px-2 pb-1.5">
              <label htmlFor={searchId} className="sr-only">
                {t("sidebar.data.searchLabel")}
              </label>
              <input
                id={searchId}
                type="text"
                placeholder={t("sidebar.data.searchPlaceholder")}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full rounded border border-border-strong bg-surface px-2 py-1 text-xs text-ink placeholder:text-ink-subtle"
              />
            </div>
          )}

          {/* Tables */}
          <div className="py-1">
            {tables.length === 0 ? (
              <div className="flex flex-col items-center gap-3 px-4 py-8 text-center">
                <LuFolderOpen className="h-8 w-8 text-ink-subtle" />
                <p className="text-xs text-ink-muted">
                  {t("sidebar.data.empty.drop")} {t("sidebar.data.empty.keyboard")}
                </p>
                <button
                  type="button"
                  onClick={loadSampleData}
                  disabled={uploading}
                  className="rounded-md bg-accent-strong px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-accent-strong-hover disabled:opacity-50"
                >
                  <span className="inline-flex items-center gap-1.5">
                    <LuChartColumnBig className="h-3.5 w-3.5" />
                    <span>{uploading ? t("sidebar.data.empty.loadingSample") : t("sidebar.data.empty.loadSample")}</span>
                  </span>
                </button>
              </div>
            ) : (
              <div className="space-y-0.5 px-2">
                {filteredTables.map((table, index) => {
                  const isExpanded = expandedTable === table.name;
                  const isGeospatialTable = hasGeometryColumn(table.columns);
                  const topMapSuggestion = table.suggestedMapFlows?.[0] ?? null;
                  const canCreateMap = isGeospatialTable && Boolean(topMapSuggestion);
                  const columnsId = `${uid}-cols-${index}`;
                  const isDeleting = deleting === table.name;
                  const candidateTableCount = tables.filter(
                    (candidate) => candidate.name !== table.name && !hasGeometryColumn(candidate.columns),
                  ).length;

                  return (
                    <div key={table.name} className="overflow-hidden rounded-lg border border-slate-200">
                      <div className="group flex items-center gap-1 px-1 py-1 hover:bg-surface-subtle focus-within:bg-surface-subtle">
                        <Tooltip label={table.name}>
                          <button
                            type="button"
                            ref={(el) => {
                              if (el) toggleRefs.current.set(table.name, el);
                              else toggleRefs.current.delete(table.name);
                            }}
                            aria-expanded={isExpanded}
                            aria-controls={isExpanded ? columnsId : undefined}
                            onClick={() => setExpandedTable(isExpanded ? null : table.name)}
                            className="flex min-w-0 flex-1 items-center gap-1.5 rounded px-1 py-1 text-left"
                          >
                            {isExpanded ? (
                              <LuChevronDown className="h-3 w-3 flex-shrink-0 text-ink-muted" />
                            ) : (
                              <LuChevronRight className="h-3 w-3 flex-shrink-0 text-ink-muted" />
                            )}
                            <LuTable2 className="h-3.5 w-3.5 flex-shrink-0 text-ink-muted" />
                            <TableName name={table.name} />{" "}
                            {isGeospatialTable && (
                              <span className="flex-shrink-0 rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-emerald-800">
                                {t("sidebar.data.row.geoBadge")}
                              </span>
                            )}{" "}
                            <span className="flex-shrink-0 text-[10px] text-ink-muted">
                              {tp("sidebar.data.row.columns", table.columns.length)}
                            </span>
                          </button>
                        </Tooltip>
                        {canCreateMap && (
                          <Tooltip label={t("sidebar.data.row.createMap", { table: table.name })}>
                            <button
                              type="button"
                              onClick={() => onCreateMapFlow(table.name, topMapSuggestion ?? undefined)}
                              className={cn(ROW_ACTION, "bg-accent-strong px-1.5 hover:bg-accent-strong-hover")}
                            >
                              <LuMap className="h-3.5 w-3.5" />
                            </button>
                          </Tooltip>
                        )}
                        <Tooltip label={t("sidebar.data.row.openAsSource", { table: table.name })}>
                          <button
                            type="button"
                            onClick={() => onAddFromNode(table.name)}
                            className={cn(ROW_ACTION, "bg-accent-strong hover:bg-accent-strong-hover")}
                          >
                            <LuPlus className="h-3.5 w-3.5" />
                          </button>
                        </Tooltip>
                        <Tooltip
                          label={
                            isDeleting
                              ? t("sidebar.data.row.deleting", { table: table.name })
                              : t("sidebar.data.row.deleteTable", { table: table.name })
                          }
                        >
                          <button
                            type="button"
                            onClick={() => requestDelete(table.name)}
                            disabled={isDeleting}
                            aria-busy={isDeleting}
                            className={cn(ROW_ACTION, "bg-danger-strong hover:bg-danger-strong-hover")}
                          >
                            {isDeleting ? <LuLoaderCircle className="h-3.5 w-3.5 animate-spin" /> : <LuX className="h-3.5 w-3.5" />}
                          </button>
                        </Tooltip>
                      </div>

                      {isExpanded && (
                        <div id={columnsId} className="border-t border-slate-200 bg-surface-subtle">
                          {isGeospatialTable && (
                            <div className="border-b border-slate-200 bg-emerald-50 px-3 py-2">
                              <div className="text-[10px] font-semibold uppercase tracking-wide text-emerald-900">
                                {t("sidebar.data.suggestion.title")}
                              </div>
                              <p className="mt-1 text-[11px] leading-4 text-emerald-900">
                                {topMapSuggestion
                                  ? tp("sidebar.data.suggestion.checked", candidateTableCount)
                                  : t("sidebar.data.suggestion.none")}
                              </p>
                              {topMapSuggestion && (
                                <div className="mt-2 rounded-md border border-emerald-300 bg-surface px-2.5 py-2">
                                  <div className="flex items-start justify-between gap-2">
                                    <div className="min-w-0">
                                      <div className="flex flex-wrap items-center gap-1.5">
                                        <span className="rounded bg-emerald-700 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-white">
                                          {t("sidebar.data.suggestion.bestMatch")}
                                        </span>
                                        <span
                                          className={`rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${getJoinStrength(topMapSuggestion.join).className}`}
                                        >
                                          {getJoinStrength(topMapSuggestion.join).label}
                                        </span>
                                        <span className="truncate text-[11px] font-semibold text-emerald-950">
                                          {topMapSuggestion.dataTableName}
                                        </span>
                                      </div>
                                      <p className="mt-1 text-[11px] leading-4 text-emerald-900">
                                        {t("sidebar.data.suggestion.joinOn", {
                                          left: topMapSuggestion.join.leftColumn,
                                          right: topMapSuggestion.join.rightColumn,
                                        })}
                                      </p>
                                    </div>
                                    <button
                                      type="button"
                                      onClick={() => onCreateMapFlow(table.name, topMapSuggestion)}
                                      aria-label={t("sidebar.data.suggestion.createLabel", { table: table.name })}
                                      className="flex-shrink-0 rounded bg-accent-strong px-2 py-1 text-[11px] font-medium text-white hover:bg-accent-strong-hover"
                                    >
                                      {t("sidebar.data.suggestion.create")}
                                    </button>
                                  </div>
                                </div>
                              )}
                            </div>
                          )}
                          {table.columns.map((col) => (
                            <div key={col.name} className="flex items-center gap-1.5 px-3 py-1 hover:bg-slate-100">
                              <ColTypeIcon type={col.type} />
                              <ColRoleBadge role={col.role} />
                              <span className="flex-1 truncate text-[11px] text-ink-secondary">{col.name}</span>
                              <span className="max-w-[55px] truncate font-mono text-[10px] text-ink-muted">
                                {col.type.split("(")[0].toLowerCase()}
                              </span>
                            </div>
                          ))}
                          {table.fileSize && (
                            <div className="border-t border-slate-200 px-3 py-1.5 text-[10px] text-ink-muted">
                              <span className="uppercase">
                                {t("sidebar.data.fileMeta", {
                                  size: formatBytes(table.fileSize),
                                  type: table.fileType ?? "",
                                })}
                              </span>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}

                {filteredTables.length === 0 && search && (
                  <div className="py-4 text-center text-xs text-ink-muted">
                    {t("sidebar.data.noResults", { query: search })}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
      {dialog && (
        <Dialog
          open={true}
          title={dialog.title}
          message={dialog.message}
          type={dialog.type}
          confirmLabel={dialog.type === "confirm" ? t("common.actions.delete") : t("common.actions.accept")}
          onConfirm={dialog.onConfirm}
          onClose={() => setDialog(null)}
        />
      )}
    </section>
  );
}
