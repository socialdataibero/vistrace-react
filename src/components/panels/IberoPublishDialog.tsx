"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { FiUploadCloud, FiX } from "react-icons/fi";
import type { DAGNode } from "@/engine/types";
import ModalShell from "@/components/ui/ModalShell";
import { t, tp } from "@/i18n";
import { displayPageName } from "@/i18n/display";
import { humanizeError } from "@/lib/errorMessages";
import { IBERO_DATA_URL } from "@/lib/iberoLinks";
import type { PersistedAppState } from "@/lib/persistence";
import type { CanvasPage } from "@/types/canvas";
import type { ChartConfig, FromConfig } from "@/types/nodes";
import { buildIberoRecipe, publishCanvasToIbero, slugify } from "@/lib/iberoPublish";
import { canPublishToIbero, useIberoStore } from "@/stores/iberoStore";

const SLUG_PATTERN = /^[a-z0-9-]+$/;

function pageLabel(pageId: string, pages: CanvasPage[]): string {
  const name = pages.find((p) => p.id === pageId)?.name;
  return name ? displayPageName(name) : "";
}

function nodeLabel(node: DAGNode, pages: CanvasPage[]): string {
  const page = pageLabel(node.pageId, pages);
  const step = t(`nodeTypes.types.${node.type}.label`);
  let detail = "";
  if (node.type === "from") detail = (node.config as FromConfig).tableName ?? "";
  if (node.type === "chart") detail = (node.config as ChartConfig).title ?? "";
  if (!page) return detail ? `${step} · ${detail}` : step;
  return detail ? t("publish.result.option", { step, detail, page }) : t("publish.result.optionNoDetail", { step, page });
}

interface IberoPublishDialogProps {
  nodes: Record<string, DAGNode>;
  pages: CanvasPage[];
  currentPageId: string;
  onPublished: (analysisId: string) => void;
  selectedNodeId: string | null;
  buildState: () => PersistedAppState;
  onClose: () => void;
}

export default function IberoPublishDialog({ nodes, pages, currentPageId, selectedNodeId, buildState, onPublished, onClose }: IberoPublishDialogProps) {
  const context = useIberoStore((s) => s.context);
  const tableRefs = useIberoStore((s) => s.tables);
  const setAnalysis = useIberoStore((s) => s.setAnalysis);

  const candidates = useMemo(
    () => Object.values(nodes).filter((n) => n.pageId === currentPageId && n.status === "success" && !!n.result?.sql),
    [nodes, currentPageId]
  );

  const [resultNodeId, setResultNodeId] = useState(() => {
    if (selectedNodeId && candidates.some((n) => n.id === selectedNodeId)) return selectedNodeId;
    return (candidates.find((n) => n.type === "table") ?? candidates[0])?.id ?? "";
  });
  const [title, setTitle] = useState(context?.analysisTitle ?? "");
  const [slug, setSlug] = useState(context?.analysisSlug ?? (context?.analysisTitle ? slugify(context.analysisTitle) : ""));
  const [slugEdited, setSlugEdited] = useState(!!context?.analysisId);
  const [folder, setFolder] = useState(context?.analysisFolder ?? "vistrace");
  const [description, setDescription] = useState(context?.analysisDescription ?? "");
  const [visibility, setVisibility] = useState<"PRIVATE" | "PUBLIC">(context?.analysisVisibility ?? "PRIVATE");
  const [mode, setMode] = useState<"update" | "create">(context?.analysisId ? "update" : "create");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<{ title: string; rows?: number | null } | null>(null);

  const uid = useId();
  const titleId = `${uid}-title`;
  const introId = `${uid}-intro`;
  const successRef = useRef<HTMLHeadingElement>(null);
  const requestClose = () => {
    if (!saving) onClose();
  };

  useEffect(() => {
    if (saved) successRef.current?.focus();
  }, [saved]);

  const preview = useMemo(() => {
    if (!context || !resultNodeId) return null;
    try {
      return buildIberoRecipe(buildState(), resultNodeId, tableRefs, context.datasetId);
    } catch {
      return null;
    }
  }, [buildState, context, resultNodeId, tableRefs]);

  const canPublish = canPublishToIbero(context);
  const sourceResourceId = preview?.recipe.tables[0]?.resourceId ?? "";

  const onTitleChange = (value: string) => {
    setTitle(value);
    if (!slugEdited) setSlug(slugify(value));
  };

  const submit = async () => {
    if (!canPublishToIbero(context) || !preview) return;
    const node = nodes[resultNodeId];
    if (!node?.result?.sql || node.pageId !== currentPageId) {
      setError(t("publish.blocked.notReady"));
      return;
    }
    if (preview.missingTables.length > 0) {
      setError(t("publish.blocked.missingTables", { dataset: context.datasetTitle, tables: preview.missingTables.join(", ") }));
      return;
    }
    if (!sourceResourceId) {
      setError(t("publish.blocked.noDatasetTable", { dataset: context.datasetTitle }));
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const analysis = await publishCanvasToIbero({
        context,
        sql: node.result.sql,
        sourceResourceId,
        title: title.trim(),
        slug,
        folder: folder.trim(),
        description: description.trim(),
        visibility,
        recipe: preview.recipe,
        update: mode === "update",
      });
      setAnalysis(analysis.id, analysis.title, {
        analysisSlug: analysis.slug,
        analysisFolder: folder.trim(),
        analysisVisibility: visibility,
        analysisDescription: description.trim(),
      });
      onPublished(analysis.id);
      setSaved({ title: analysis.title, rows: analysis.resultRowCount });
    } catch (err) {
      const human = humanizeError(err);
      setError(human.detail ? `${human.title} ${human.detail}` : human.title);
    } finally {
      setSaving(false);
    }
  };

  const inputClass =
    "w-full rounded-lg border border-border-strong px-3 py-2 text-sm text-ink placeholder:text-ink-subtle focus:border-accent-strong";
  const labelClass = "mb-1 block text-xs font-semibold text-ink-secondary";
  const helperClass = "mt-1 text-xs text-ink-muted";
  const slugValid = SLUG_PATTERN.test(slug);
  const showSlugError = !slugValid && (slug !== "" || title.trim() !== "");
  const formValid = !!resultNodeId && title.trim().length >= 2 && slugValid && folder.trim().length > 0;
  const currentPageName = pageLabel(currentPageId, pages);
  const blockedMessage =
    preview && preview.missingTables.length > 0 && context
      ? t("publish.blocked.missingTables", { dataset: context.datasetTitle, tables: preview.missingTables.join(", ") })
      : null;

  return (
    <ModalShell open onClose={requestClose} closeOnBackdrop={!saving} labelledBy={titleId} describedBy={introId} className="w-full max-w-lg">
      <div className="flex items-start justify-between border-b border-slate-100 px-5 py-4">
        <div className="min-w-0">
          <h2 id={titleId} className="m-0 text-sm font-semibold text-ink">{t("publish.dialog.title")}</h2>
          {context && (
            <p className="mt-0.5 truncate text-xs text-ink-muted">
              {t("publish.dialog.subtitle", { dataset: context.datasetTitle, organization: context.organizationName })}
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={requestClose}
          disabled={saving}
          className="rounded-md p-1 text-ink-muted hover:bg-slate-100 disabled:opacity-50"
          aria-label={t("publish.dialog.close")}
        >
          <FiX size={16} />
        </button>
      </div>

      {saved ? (
        <div className="px-5 py-6" role="status">
          <h3 ref={successRef} tabIndex={-1} className="m-0 text-base font-semibold text-ink">{t("publish.success.title")}</h3>
          <p id={introId} className="mt-2 text-sm text-ink-secondary">
            {saved.rows != null
              ? tp("publish.success.bodyRows", saved.rows, { title: saved.title, dataset: context?.datasetTitle ?? "" })
              : t("publish.success.body", { title: saved.title, dataset: context?.datasetTitle ?? "" })}{" "}
            {t("publish.success.hint")}
          </p>
          <div className="mt-5 flex flex-wrap justify-end gap-2">
            <button type="button" onClick={onClose} className="rounded-lg px-3 py-2 text-sm text-ink-secondary hover:bg-slate-100">
              {t("publish.success.keepEditing")}
            </button>
            <a
              href={IBERO_DATA_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="rounded-lg bg-accent-strong px-4 py-2 text-sm font-medium text-white hover:bg-accent-strong-hover"
            >
              {t("publish.success.open")}
              <span className="sr-only"> {t("publish.success.newTab")}</span>
            </a>
          </div>
        </div>
      ) : !canPublish ? (
        <p id={introId} className="m-0 px-5 py-6 text-sm text-ink-secondary">
          {context && !context.canPublish
            ? t("publish.blocked.noRole")
            : context
            ? t("publish.blocked.expired")
            : t("publish.blocked.notConnected")}
        </p>
      ) : (
        <form
          className="flex flex-col gap-3 px-5 py-4"
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          <p id={introId} className="m-0 text-sm text-ink-secondary">{t("publish.dialog.intro")}</p>

          {context?.analysisId && (
            <fieldset className="m-0 border-0 p-0">
              <legend className={labelClass}>{t("publish.mode.legend")}</legend>
              <div className="flex flex-col gap-1.5 text-sm text-ink-secondary sm:flex-row sm:gap-4">
                <label className="flex items-center gap-1.5">
                  <input type="radio" name="ibero-mode" checked={mode === "update"} onChange={() => {
                    setMode("update");
                    setSlug(context.analysisSlug ?? slugify(context.analysisTitle ?? title));
                    setSlugEdited(true);
                    setFolder(context.analysisFolder ?? "vistrace");
                    setVisibility(context.analysisVisibility ?? "PRIVATE");
                    setDescription(context.analysisDescription ?? "");
                  }} />
                  {t("publish.mode.update", { title: context.analysisTitle ?? "" })}
                </label>
                <label className="flex items-center gap-1.5">
                  <input type="radio" name="ibero-mode" checked={mode === "create"} onChange={() => {
                    setMode("create");
                    setSlug(slugify(title));
                    setSlugEdited(false);
                    setFolder("vistrace");
                    setVisibility("PRIVATE");
                    setDescription("");
                  }} />
                  {t("publish.mode.create")}
                </label>
              </div>
            </fieldset>
          )}

          <div>
            <label className={labelClass} htmlFor="ibero-result-node">{t("publish.result.label")}</label>
            {candidates.length === 0 ? (
              <p className="m-0 rounded-lg bg-amber-50 px-3 py-2 text-xs text-warning-ink">{t("publish.result.empty")}</p>
            ) : (
              <>
                <select
                  id="ibero-result-node"
                  className={inputClass}
                  value={resultNodeId}
                  onChange={(e) => setResultNodeId(e.target.value)}
                  aria-describedby="ibero-result-help"
                >
                  {candidates.map((n) => (
                    <option key={n.id} value={n.id}>{nodeLabel(n, pages)}</option>
                  ))}
                </select>
                <p id="ibero-result-help" className={helperClass}>{t("publish.result.helper", { page: currentPageName })}</p>
              </>
            )}
          </div>

          <div>
            <label className={labelClass} htmlFor="ibero-title">{t("publish.title.label")}</label>
            <input
              id="ibero-title"
              className={inputClass}
              value={title}
              onChange={(e) => onTitleChange(e.target.value)}
              required
              minLength={2}
              aria-describedby="ibero-title-help"
            />
            <p id="ibero-title-help" className={helperClass}>{t("publish.title.helper")}</p>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className={labelClass} htmlFor="ibero-slug">{t("publish.slug.label")}</label>
              <input
                id="ibero-slug"
                className={inputClass}
                value={slug}
                onChange={(e) => {
                  setSlug(e.target.value);
                  setSlugEdited(true);
                }}
                required
                aria-invalid={showSlugError || undefined}
                aria-describedby={showSlugError ? "ibero-slug-help ibero-slug-error" : "ibero-slug-help"}
              />
              <p id="ibero-slug-help" className={helperClass}>{t("publish.slug.helper")}</p>
              {showSlugError && (
                <p id="ibero-slug-error" role="alert" className="mt-1 text-xs font-medium text-danger-ink">{t("publish.slug.error")}</p>
              )}
            </div>
            <div>
              <label className={labelClass} htmlFor="ibero-folder">{t("publish.folder.label")}</label>
              <input
                id="ibero-folder"
                className={inputClass}
                value={folder}
                onChange={(e) => setFolder(e.target.value)}
                required
                aria-describedby="ibero-folder-help"
              />
              <p id="ibero-folder-help" className={helperClass}>{t("publish.folder.helper")}</p>
            </div>
          </div>
          <div>
            <label className={labelClass} htmlFor="ibero-description">{t("publish.description.label")}</label>
            <textarea id="ibero-description" className={inputClass} rows={2} value={description} onChange={(e) => setDescription(e.target.value)} />
          </div>
          <div>
            <label className={labelClass} htmlFor="ibero-visibility">{t("publish.visibility.label")}</label>
            <select
              id="ibero-visibility"
              className={inputClass}
              value={visibility}
              aria-describedby="ibero-visibility-help"
              onChange={(e) => setVisibility(e.target.value as "PRIVATE" | "PUBLIC")}
            >
              <option value="PRIVATE">{t("publish.visibility.private")}</option>
              <option value="PUBLIC">{t("publish.visibility.public")}</option>
            </select>
            <p id="ibero-visibility-help" className={helperClass}>{t("publish.visibility.helper")}</p>
          </div>

          {blockedMessage && <p className="m-0 rounded-lg bg-amber-50 px-3 py-2 text-xs text-warning-ink">{blockedMessage}</p>}
          {error && <p className="m-0 rounded-lg bg-red-50 px-3 py-2 text-xs text-danger-ink" role="alert">{error}</p>}

          <div className="mt-1 flex justify-end gap-2">
            <button type="button" onClick={requestClose} disabled={saving} className="rounded-lg px-3 py-2 text-sm text-ink-secondary hover:bg-slate-100">
              {t("publish.actions.cancel")}
            </button>
            <button
              type="submit"
              disabled={saving || !formValid || !sourceResourceId || !!preview?.missingTables.length}
              className="flex items-center gap-2 rounded-lg bg-accent-strong px-4 py-2 text-sm font-medium text-white hover:bg-accent-strong-hover disabled:cursor-not-allowed disabled:opacity-50"
            >
              <FiUploadCloud size={15} />
              {saving ? t("publish.actions.saving") : mode === "update" && context?.analysisId ? t("publish.actions.update") : t("publish.actions.create")}
            </button>
          </div>
        </form>
      )}
    </ModalShell>
  );
}
