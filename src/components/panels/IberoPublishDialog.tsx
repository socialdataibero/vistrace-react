"use client";

import { formatCount } from "@/lib/formatCount";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { FiLoader, FiUploadCloud, FiX } from "react-icons/fi";
import type { DAGNode } from "@/engine/types";
import type { PersistedAppState } from "@/lib/persistence";
import type { CanvasPage } from "@/types/canvas";
import type { ChartConfig, FromConfig, NodeType } from "@/types/nodes";
import { buildIberoRecipe, publishCanvasToIbero, slugify } from "@/lib/iberoPublish";
import { canPublishToIbero, useIberoStore } from "@/stores/iberoStore";

const NODE_TYPE_LABELS: Record<NodeType, string> = {
  from: "Tabla origen",
  sql: "SQL",
  group: "Agrupar",
  join: "Unir",
  chart: "Gráfica",
  table: "Tabla",
  distinct: "Valores únicos",
  javascript: "JavaScript",
  controls: "Controles",
};

function nodeLabel(node: DAGNode, pages: CanvasPage[]): string {
  const page = pages.find((p) => p.id === node.pageId)?.name;
  let detail = "";
  if (node.type === "from") detail = (node.config as FromConfig).tableName ?? "";
  if (node.type === "chart") detail = (node.config as ChartConfig).title ?? "";
  const base = detail ? `${NODE_TYPE_LABELS[node.type]} · ${detail}` : NODE_TYPE_LABELS[node.type];
  return page ? `${base} (${page})` : base;
}

interface IberoPublishDialogProps {
  nodes: Record<string, DAGNode>;
  pages: CanvasPage[];
  currentPageId: string;
  onPublished: (analysisId: string, resultNodeId: string) => void;
  selectedNodeId: string | null;
  buildState: () => PersistedAppState;
  workspaceNotice?: { title: string; message: string } | null;
  onClose: () => void;
  onDismissNotice: () => void;
}

export default function IberoPublishDialog({ nodes, pages, currentPageId, selectedNodeId, buildState, onPublished, workspaceNotice, onClose, onDismissNotice }: IberoPublishDialogProps) {
  const context = useIberoStore((s) => s.context);
  const tableRefs = useIberoStore((s) => s.tables);
  const setAnalysis = useIberoStore((s) => s.setAnalysis);

  const candidates = useMemo(
    () => Object.values(nodes).filter((n) => n.pageId === currentPageId && n.status === "success" && !!n.result?.sql),
    [nodes, currentPageId]
  );

  const [resultChoice, setResultChoice] = useState<string>();
  const savedResultNodeId = pages.find((page) => page.id === currentPageId)?.iberoResultNodeId;
  const savedResult = savedResultNodeId ? nodes[savedResultNodeId] : undefined;
  const defaultResultNodeId = (savedResult?.pageId === currentPageId ? savedResult.id : undefined)
    ?? candidates.find((node) => node.id === selectedNodeId)?.id
    ?? (candidates.find((node) => node.type === "table") ?? candidates[0])?.id ?? "";
  const resultNodeId = resultChoice ?? defaultResultNodeId;
  const resultReady = candidates.some((node) => node.id === resultNodeId);
  const resultPending = nodes[resultNodeId]?.status === "running";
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
  const dialogRef = useRef<HTMLDialogElement>(null);
  const feedbackRef = useRef<HTMLParagraphElement>(null);

  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const opener = document.activeElement;
    dialog.showModal();
    return () => {
      dialog.close();
      if (opener instanceof HTMLElement) opener.focus();
    };
  }, []);

  useEffect(() => {
    if (error || saved) feedbackRef.current?.focus();
  }, [error, saved]);

  const preview = useMemo(() => {
    if (!context || !resultReady) return null;
    try {
      return buildIberoRecipe(buildState(), resultNodeId, tableRefs, context.datasetId);
    } catch {
      return null;
    }
  }, [buildState, context, resultNodeId, resultReady, tableRefs]);

  const canPublish = canPublishToIbero(context);
  const sourceResourceId = preview?.recipe.tables[0]?.resourceId ?? "";

  const onTitleChange = (value: string) => {
    setTitle(value);
    if (!slugEdited) setSlug(slugify(value));
  };

  const submit = async () => {
    if (saving || !canPublishToIbero(context) || !preview) return;
    const node = nodes[resultNodeId];
    if (!node?.result?.sql || node.pageId !== currentPageId) {
      setError("Ejecuta el nodo antes de guardarlo.");
      return;
    }
    if (preview.missingTables.length > 0) {
      setError(`No se puede guardar: estas tablas no están vinculadas al dataset actual de Ibero Data: ${preview.missingTables.join(", ")}.`);
      return;
    }
    if (!sourceResourceId) {
      setError("El canvas no usa ninguna tabla de este dataset de Ibero Data.");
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
        analysisEditVersion: analysis.editVersion,
        analysisSlug: analysis.slug,
        analysisFolder: folder.trim(),
        analysisVisibility: visibility,
        analysisDescription: description.trim(),
      });
      onPublished(analysis.id, resultNodeId);
      setSaved({ title: analysis.title, rows: analysis.resultRowCount });
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo guardar el análisis.");
    } finally {
      setSaving(false);
    }
  };

  const inputClass = "w-full min-w-0 min-h-11 rounded-lg border border-[var(--line)] bg-white px-3 py-2 text-sm";
  const labelClass = "mb-1 block text-xs font-semibold text-slate-600";
  const formValid = resultReady && title.trim().length >= 2 && /^[a-z0-9-]+$/.test(slug) && folder.trim().length > 0;

  return (
    <dialog
      ref={dialogRef}
      className="ibero-publish-dialog"
      lang="es"
      aria-labelledby="ibero-publish-title"
      onCancel={(event) => {
        event.preventDefault();
        if (!saving) onClose();
      }}
      onClick={(event) => {
        if (!saving && event.target === event.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[calc(90dvh-2px)] flex-col">
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-[var(--line)] px-4 py-2 text-[var(--ink)]">
          <div className="min-w-0">
            <h2 id="ibero-publish-title" className="text-sm font-semibold">Guardar análisis en Ibero Data</h2>
            {context && (
              <p className="mt-1 break-words text-xs text-slate-600">
                {context.organizationName} / {context.datasetTitle}
              </p>
            )}
          </div>
          <button type="button" onClick={onClose} disabled={saving} className="grid size-11 shrink-0 place-items-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-800" aria-label="Cerrar">
            <FiX size={16} />
          </button>
        </div>

        {saved ? (
          <div className="px-5 py-6">
            <p ref={feedbackRef} role="status" tabIndex={-1} className="text-sm">
              Se guardó <span className="font-semibold">{saved.title}</span> en Ibero Data
              {saved.rows != null ? ` (${formatCount(saved.rows, "fila", "filas")})` : ""}. Aparecerá en Ibero Data al recargar la página del dataset.
            </p>
            <div className="mt-4 flex justify-end">
              <button onClick={onClose} className="ibero-publish-primary min-h-11 px-4 text-sm font-semibold">
                Listo
              </button>
            </div>
          </div>
        ) : !canPublish ? (
          <div className="px-5 py-6 text-sm text-slate-600">
            {context && !context.canPublish
              ? `Puedes explorar estos datos, pero para guardar análisis en Ibero Data necesitas el rol de Administrador o Editor en esta organización.`
              : context
              ? "Tu permiso para guardar en Ibero Data expiró. Vuelve a abrir vistrace desde el recurso en Ibero Data."
              : "Este canvas no está conectado a Ibero Data. Ábrelo desde un recurso con \"Crear análisis con vistrace\"."}
          </div>
        ) : (
          <form
            className="flex min-h-0 flex-col"
            aria-busy={saving}
            onSubmit={(e) => {
              e.preventDefault();
              void submit();
            }}
          >
            <div className="min-h-0 overflow-y-auto overscroll-contain px-5 py-4">
              <fieldset disabled={saving} className="flex min-w-0 flex-col gap-3">
                {context?.analysisId && (
                  <div>
                    <span className={labelClass}>Acción</span>
                    <div className="flex flex-wrap gap-x-4 text-sm">
                      <label className="flex min-h-11 items-center gap-2 [overflow-wrap:anywhere]">
                        <input type="radio" name="ibero-mode" checked={mode === "update"} onChange={() => {
                          setMode("update");
                          setSlug(context.analysisSlug ?? slugify(context.analysisTitle ?? title));
                          setSlugEdited(true);
                          setFolder(context.analysisFolder ?? "vistrace");
                          setVisibility(context.analysisVisibility ?? "PRIVATE");
                          setDescription(context.analysisDescription ?? "");
                        }} />
                        Actualizar “{context.analysisTitle}”
                      </label>
                      <label className="flex min-h-11 items-center gap-2">
                        <input type="radio" name="ibero-mode" checked={mode === "create"} onChange={() => {
                          setMode("create");
                          setSlug(slugify(title));
                          setSlugEdited(false);
                          setFolder("vistrace");
                          setVisibility("PRIVATE");
                          setDescription("");
                        }} />
                        Crear uno nuevo
                      </label>
                    </div>
                  </div>
                )}

                <div>
                  <label className={labelClass} htmlFor="ibero-result-node">Nodo con el resultado</label>
                  {!resultNodeId && candidates.length === 0 ? (
                    <p className="text-xs text-amber-700">Ejecuta al menos un nodo de esta página para poder guardarlo.</p>
                  ) : (
                    <select id="ibero-result-node" className={inputClass} value={resultNodeId} disabled={candidates.length === 0} onChange={(e) => setResultChoice(e.target.value)}>
                      {!resultReady && <option value={resultNodeId} disabled>{resultPending ? "Ejecutando…" : "Resultado pendiente"}</option>}
                      {candidates.map((n) => (
                        <option key={n.id} value={n.id}>{nodeLabel(n, pages)}</option>
                      ))}
                    </select>
                  )}
                  {resultNodeId && !resultReady && (
                    <p role="status" className="mt-1 text-xs text-slate-600">
                      {resultPending ? "Espera a que termine el nodo seleccionado." : "Ejecuta el nodo seleccionado para guardar su resultado."}
                    </p>
                  )}
                  <p className="mt-1 text-xs text-slate-600">
                    Se guardan todos los datos de este nodo y la receta completa de su página.
                  </p>
                </div>

                <div>
                  <label className={labelClass} htmlFor="ibero-title">Título</label>
                  <input id="ibero-title" className={inputClass} value={title} onChange={(e) => onTitleChange(e.target.value)} required minLength={2} />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className={labelClass} htmlFor="ibero-slug">Slug</label>
                    <input
                      id="ibero-slug"
                      className={inputClass}
                      value={slug}
                      onChange={(e) => {
                        setSlug(e.target.value);
                        setSlugEdited(true);
                      }}
                      pattern="[a-z0-9\-]+"
                      required
                    />
                  </div>
                  <div>
                    <label className={labelClass} htmlFor="ibero-folder">Carpeta</label>
                    <input id="ibero-folder" className={inputClass} value={folder} onChange={(e) => setFolder(e.target.value)} required />
                  </div>
                </div>
                <div>
                  <label className={labelClass} htmlFor="ibero-description">Descripción</label>
                  <textarea id="ibero-description" className={inputClass} rows={2} value={description} onChange={(e) => setDescription(e.target.value)} />
                </div>
                <div>
                  <label className={labelClass} htmlFor="ibero-visibility">Visibilidad</label>
                  <select
                    id="ibero-visibility"
                    className={inputClass}
                    value={visibility}
                    onChange={(e) => setVisibility(e.target.value as "PRIVATE" | "PUBLIC")}
                  >
                    <option value="PRIVATE">Privado</option>
                    <option value="PUBLIC">Público</option>
                  </select>
                </div>

                {preview && preview.missingTables.length > 0 && (
                  <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
                    No se puede guardar: estas tablas no están vinculadas al dataset actual de Ibero Data: <strong>{preview.missingTables.join(", ")}</strong>.
                  </p>
                )}
                {workspaceNotice && (
                  <div className="border-l-4 border-amber-600 bg-white px-3 py-2 text-sm">
                    <p role="status"><strong>{workspaceNotice.title}</strong> {workspaceNotice.message}</p>
                    <button type="button" onClick={onDismissNotice} className="min-h-11 px-2 font-semibold">Entendido</button>
                  </div>
                )}
                {error && <p ref={feedbackRef} tabIndex={-1} className="border-l-4 border-red-700 bg-white px-3 py-2 text-sm text-red-700" role="alert">{error}</p>}
              </fieldset>
            </div>
            <div className="flex shrink-0 flex-wrap justify-end gap-2 border-t border-[var(--line)] px-5 py-3">
              <button type="button" onClick={onClose} disabled={saving} className="min-h-11 rounded-lg border border-[var(--line)] px-3 text-sm">
                Cancelar
              </button>
              <button
                type="submit"
                disabled={saving || !formValid || !sourceResourceId || !!preview?.missingTables.length}
                className="ibero-publish-primary flex min-h-11 items-center gap-2 px-4 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-50"
              >
                {saving
                  ? <FiLoader aria-hidden="true" size={15} className="motion-safe:animate-spin" />
                  : <FiUploadCloud aria-hidden="true" size={15} />}
                {saving ? "Guardando…" : mode === "update" && context?.analysisId ? "Actualizar análisis" : "Guardar análisis"}
              </button>
            </div>
          </form>
        )}
      </div>
    </dialog>
  );
}
