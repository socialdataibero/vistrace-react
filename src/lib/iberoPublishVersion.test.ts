import { afterEach, describe, expect, it, vi } from "vitest";
import { publishCanvasToIbero } from "./iberoPublish";
import { parseIberoContext } from "@/stores/iberoStore";
import { iberoContext } from "@/test/iberoFixtures";
import type { PublishToIberoInput } from "./iberoPublish";

afterEach(() => vi.unstubAllGlobals());

function input(update = true): PublishToIberoInput {
  return { context: parseIberoContext({ ...iberoContext(), analysisEditVersion: 3 })!,
    sql: "SELECT 1", sourceResourceId: "resource-a", title: "Analysis", slug: "analysis", folder: "vistrace",
    visibility: "PRIVATE", recipe: {} as PublishToIberoInput["recipe"], update,
  } as PublishToIberoInput;
}

describe("publish edit version", () => {
  it("preserves the handoff version and includes it only on updates", async () => {
    const fetchMock = vi.fn().mockImplementation(async () => new Response(JSON.stringify({ id: "analysis-a", editVersion: 4 })));
    vi.stubGlobal("fetch", fetchMock);
    await publishCanvasToIbero(input());
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toMatchObject({ analysisId: "analysis-a", analysisEditVersion: 3 });
    await publishCanvasToIbero(input(false));
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).not.toHaveProperty("analysisEditVersion");
  });

  it("explains stale_edit in Spanish with an action that refreshes the handoff", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({ code: "stale_edit", message: "Internal English message" }), { status: 409 })));
    await expect(publishCanvasToIbero(input())).rejects.toThrow("Vuelve a abrir el análisis desde Ibero Data");
  });
});
