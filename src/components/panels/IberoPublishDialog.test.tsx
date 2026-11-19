import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import IberoPublishDialog from "./IberoPublishDialog";
import { useIberoStore } from "@/stores/iberoStore";
import { canvasFixture, iberoContext } from "@/test/iberoFixtures";
import { publishCanvasToIbero } from "@/lib/iberoPublish";
import { t } from "@/i18n";
import { IBERO_DATA_URL } from "@/lib/iberoLinks";

vi.mock("@/lib/iberoPublish", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/iberoPublish")>(),
  publishCanvasToIbero: vi.fn(),
}));

beforeEach(() => {
  vi.mocked(publishCanvasToIbero).mockReset();
  useIberoStore.getState().setContext(iberoContext());
  useIberoStore.getState().registerTable("data", { datasetId: "dataset-a", resourceId: "resource-a" });
});

function showDialog(state = canvasFixture()) {
  state.canvas.pages.push({ id: "page-b", name: "Another page", order: 1 });
  state.dag.nodes.other = { ...state.dag.nodes.result, id: "other", pageId: "page-b" };
  const onPublished = vi.fn();
  render(<IberoPublishDialog nodes={state.dag.nodes} pages={state.canvas.pages} currentPageId="page-a" selectedNodeId="other" buildState={() => state} onPublished={onPublished} onClose={vi.fn()} />);
  return { state, onPublished };
}

describe("publish current Ibero analysis", () => {
  it("offers only results from the current page, even when another page's result is selected", () => {
    showDialog();
    expect(screen.getAllByRole("option", { name: new RegExp(t("nodeTypes.types.table.label")) })).toHaveLength(1);
    expect(screen.getByLabelText(t("publish.result.label"))).toHaveValue("result");
  });

  it("prefills existing metadata and sends it to the current dataset and update target", async () => {
    vi.mocked(publishCanvasToIbero).mockResolvedValue({ id: "analysis-a", title: "Existing analysis", slug: "custom-slug", status: "READY" });
    const { onPublished } = showDialog();
    expect(screen.getByLabelText(t("publish.slug.label"))).toHaveValue("custom-slug");
    expect(screen.getByLabelText(t("publish.folder.label"))).toHaveValue("custom-folder");
    expect(screen.getByLabelText(t("publish.description.label"))).toHaveValue("Existing description");
    expect(screen.getByLabelText(t("publish.visibility.label"))).toHaveValue("PUBLIC");
    fireEvent.change(screen.getByLabelText(t("publish.title.label")), { target: { value: "Changed title" } });
    expect(screen.getByLabelText(t("publish.slug.label"))).toHaveValue("custom-slug");
    fireEvent.click(screen.getByRole("button", { name: t("publish.actions.update") }));
    await waitFor(() => expect(publishCanvasToIbero).toHaveBeenCalledOnce());
    expect(vi.mocked(publishCanvasToIbero).mock.calls[0][0]).toMatchObject({
      context: { analysisId: "analysis-a", datasetId: "dataset-a" },
      slug: "custom-slug", folder: "custom-folder", description: "Existing description", visibility: "PUBLIC", update: true,
    });
    await waitFor(() => expect(onPublished).toHaveBeenCalledWith("analysis-a"));
    expect(await screen.findByRole("heading", { name: t("publish.success.title") })).toBeInTheDocument();
  });

  it("refuses unmapped sources instead of using the context resource as a fallback", () => {
    useIberoStore.getState().registerTable("data", { datasetId: "another-dataset", resourceId: "unrelated" });
    showDialog();
    expect(screen.getByText(/No se puede guardar/)).toHaveTextContent("data");
    const button = screen.getByRole("button", { name: t("publish.actions.update") });
    expect(button).toBeDisabled();
    fireEvent.submit(button.closest("form")!);
    expect(publishCanvasToIbero).not.toHaveBeenCalled();
    expect(screen.getByRole("alert")).toHaveTextContent("no forman parte del dataset");
  });

  it("refuses a raw SQL source that is outside the current dataset", () => {
    const state = canvasFixture();
    state.dag.nodes.query = { ...state.dag.nodes.source, id: "query", type: "sql", config: { query: 'SELECT * FROM data JOIN unrelated ON true', autoRun: true } };
    showDialog(state);
    expect(screen.getByText(/No se puede guardar/)).toHaveTextContent("unrelated");
    expect(screen.getByRole("button", { name: t("publish.actions.update") })).toBeDisabled();
  });

  it("keeps creation defaults when switching to a new analysis", () => {
    showDialog();
    fireEvent.click(screen.getByRole("radio", { name: t("publish.mode.create") }));
    expect(screen.getByLabelText(t("publish.slug.label"))).toHaveValue("existing-analysis");
    expect(screen.getByLabelText(t("publish.folder.label"))).toHaveValue("vistrace");
    expect(screen.getByLabelText(t("publish.description.label"))).toHaveValue("");
    expect(screen.getByLabelText(t("publish.visibility.label"))).toHaveValue("PRIVATE");
    expect(screen.getByLabelText(t("publish.visibility.label"))).toHaveAccessibleDescription(t("publish.visibility.helper"));
  });

  it("is a labelled dialog with an intro sentence and a fieldset for the mode choice", () => {
    showDialog();
    const dialog = screen.getByRole("dialog", { name: t("publish.dialog.title") });
    expect(dialog).toHaveAccessibleDescription(t("publish.dialog.intro"));
    expect(screen.getByRole("group", { name: t("publish.mode.legend") })).toBeInTheDocument();
  });

  it("names pages and steps in Spanish", () => {
    const state = canvasFixture();
    state.canvas.pages[0].name = "Page 1";
    showDialog(state);
    expect(screen.getByRole("option", { name: new RegExp(`${t("nodeTypes.types.table.label")} — Página 1`) })).toBeInTheDocument();
  });

  it("explains an invalid web address inline instead of failing silently", () => {
    showDialog();
    const slug = screen.getByLabelText(t("publish.slug.label"));
    expect(slug).not.toHaveAttribute("aria-invalid");
    fireEvent.change(slug, { target: { value: "Ventas 2024" } });
    expect(slug).toHaveAttribute("aria-invalid", "true");
    const error = screen.getByText(t("publish.slug.error"));
    expect(slug.getAttribute("aria-describedby")).toContain(error.id);
    expect(screen.getByRole("button", { name: t("publish.actions.update") })).toBeDisabled();
    fireEvent.change(slug, { target: { value: "ventas-2024" } });
    expect(slug).not.toHaveAttribute("aria-invalid");
    expect(screen.queryByText(t("publish.slug.error"))).not.toBeInTheDocument();
  });

  it("shows where the analysis was saved and links to Ibero Data in a new tab", async () => {
    vi.mocked(publishCanvasToIbero).mockResolvedValue({ id: "analysis-a", title: "Existing analysis", slug: "custom-slug", status: "READY", resultRowCount: 1200 });
    showDialog();
    fireEvent.click(screen.getByRole("button", { name: t("publish.actions.update") }));
    const heading = await screen.findByRole("heading", { name: t("publish.success.title") });
    expect(heading).toHaveFocus();
    expect(screen.getByText(/Guardamos «Existing analysis»/)).toHaveTextContent("dataset-a");
    const link = screen.getByRole("link", { name: new RegExp(t("publish.success.open")) });
    expect(link).toHaveAttribute("href", IBERO_DATA_URL);
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", expect.stringContaining("noopener"));
    expect(screen.getByRole("button", { name: t("publish.success.keepEditing") })).toBeInTheDocument();
  });

  it("shows backend failures in plain Spanish", async () => {
    vi.mocked(publishCanvasToIbero).mockRejectedValue(new Error("HTTP 500"));
    showDialog();
    fireEvent.click(screen.getByRole("button", { name: t("publish.actions.update") }));
    const alert = await screen.findByRole("alert");
    expect(alert).not.toHaveTextContent("HTTP 500");
    expect(alert.textContent?.length).toBeGreaterThan(10);
  });

  it("closes with Escape and does not close while saving", async () => {
    let resolve!: (value: never) => void;
    vi.mocked(publishCanvasToIbero).mockReturnValue(new Promise((r) => { resolve = r as never; }));
    const onClose = vi.fn();
    const state = canvasFixture();
    render(<IberoPublishDialog nodes={state.dag.nodes} pages={state.canvas.pages} currentPageId="page-a" selectedNodeId="result" buildState={() => state} onPublished={vi.fn()} onClose={onClose} />);
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: t("publish.actions.update") }));
    await screen.findByRole("button", { name: t("publish.actions.saving") });
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
    resolve(undefined as never);
  });
});
