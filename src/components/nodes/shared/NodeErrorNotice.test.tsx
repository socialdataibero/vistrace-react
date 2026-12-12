import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { t } from "@/i18n";
import NodeErrorNotice from "./NodeErrorNotice";

const JOIN_ERROR =
  "Error: Conversion Error: Could not convert string 'Counter-Strike 2' to INT64 when casting from source column name\n" +
  'LINE 1: ..." LEFT JOIN "_node_015c13b4-492c-4614-b55f-84b6107e9100" ON';

describe("NodeErrorNotice", () => {
  it("is a named group (not an alert) with a plain Spanish title, what happened and how to fix it", () => {
    render(
      <NodeErrorNotice
        error={JOIN_ERROR}
        context={{ nodeType: "join", join: { leftColumn: "name", rightColumn: "appid", leftType: "VARCHAR", rightType: "BIGINT" } }}
      />
    );
    expect(screen.queryByRole("alert")).toBeNull();
    const alert = screen.getByRole("group", { name: t("nodes.errorNotice.groupLabel") });
    expect(within(alert).getByText(t("errors.conversion.joinTitle"))).toBeInTheDocument();
    expect(alert).toHaveTextContent("Counter-Strike 2");
    expect(alert).toHaveTextContent(t("common.errorDetails.howToFix"));
  });

  it("announces only title and hint, and only when asked to (error appeared or changed)", async () => {
    render(<NodeErrorNotice error="Error: Join node requires two input connections" announce />);
    const alert = await screen.findByRole("alert");
    await waitFor(() => expect(alert).toHaveTextContent(t("errors.joinInputs.title")));
    expect(alert).not.toHaveTextContent(t("common.errorDetails.technicalDetails"));
    expect(alert).not.toHaveTextContent(t("common.errorDetails.copyDetails"));
  });

  it("never shows internal step ids outside the collapsed technical details", () => {
    const { container } = render(<NodeErrorNotice error={JOIN_ERROR} context={{ nodeType: "join" }} />);
    const details = container.querySelector("details")!;
    const visible = container.cloneNode(true) as HTMLElement;
    visible.querySelector("details")!.remove();
    expect(visible.textContent).not.toContain("_node_");
    expect(details).not.toHaveAttribute("open");
  });

  it("keeps the raw text under a collapsed 'Detalles técnicos'", () => {
    const { container } = render(<NodeErrorNotice error={JOIN_ERROR} context={{ nodeType: "join" }} />);
    expect(container.querySelector("details")).not.toHaveAttribute("open");
    expect(screen.getByText(t("common.errorDetails.technicalDetails"))).toBeInTheDocument();
    expect(container.querySelector("pre")).toHaveTextContent("Conversion Error: Could not convert string");
  });

  it("copies the technical details to the clipboard", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    render(<NodeErrorNotice error="Error: Out of Memory Error: boom" />);
    fireEvent.click(screen.getByRole("button", { name: t("common.errorDetails.copyDetails") }));
    expect(writeText).toHaveBeenCalledWith("Out of Memory Error: boom");
    expect(await screen.findByText(t("common.actions.copied"))).toBeInTheDocument();
  });

  it("copies the English original of a known fixed message, not the Spanish text", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    render(<NodeErrorNotice error="Upstream node has no results." context={{ nodeType: "javascript" }} />);
    fireEvent.click(screen.getByRole("button", { name: t("common.errorDetails.copyDetails") }));
    expect(writeText).toHaveBeenCalledWith("Upstream node has no results.");
    expect(await screen.findByText(t("common.actions.copied"))).toBeInTheDocument();
  });

  it("shows a known engine message in Spanish inside the technical details, with the original", () => {
    const { container } = render(
      <NodeErrorNotice error="Error: Upstream node has no results." context={{ nodeType: "javascript" }} />,
    );
    const pre = container.querySelector("pre")!;
    expect(pre).toHaveTextContent(t("errors.upstreamEmpty.title"));
    expect(pre).toHaveTextContent("(original: Upstream node has no results.)");
  });
});
