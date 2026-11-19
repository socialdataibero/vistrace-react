import { afterEach, describe, expect, it, vi } from "vitest";
import { copyText } from "@/lib/clipboard";
import { t } from "@/i18n";

const original = Object.getOwnPropertyDescriptor(navigator, "clipboard");

function setClipboard(value: unknown) {
  Object.defineProperty(navigator, "clipboard", { value, configurable: true });
}

afterEach(() => {
  if (original) Object.defineProperty(navigator, "clipboard", original);
  else setClipboard(undefined);
});

describe("copyText", () => {
  it("returns true only when writeText resolves", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    setClipboard({ writeText });
    await expect(copyText("https://x/s/1")).resolves.toBe(true);
    expect(writeText).toHaveBeenCalledWith("https://x/s/1");
  });

  it("returns false when the browser rejects the write", async () => {
    setClipboard({ writeText: vi.fn().mockRejectedValue(new Error("NotAllowedError")) });
    await expect(copyText("u")).resolves.toBe(false);
  });

  it("returns false when there is no clipboard API", async () => {
    setClipboard(undefined);
    await expect(copyText("u")).resolves.toBe(false);
  });
});

describe("share dialog copy", () => {
  it("only claims the copy in the copied variant and always shows the link", () => {
    const copied = t("shell.share.createdMessageCopied", { url: "https://x/s/1" });
    const manual = t("shell.share.createdMessageManual", { url: "https://x/s/1" });
    expect(copied).toContain("Enlace copiado al portapapeles");
    expect(manual).not.toContain("copiado");
    expect(manual).toContain("Copia el enlace:");
    for (const text of [copied, manual]) {
      expect(text).toContain("https://x/s/1");
      expect(text).toContain("El enlace se puede abrir una sola vez");
      expect(text).not.toContain("durante 24 horas.");
    }
  });
});
