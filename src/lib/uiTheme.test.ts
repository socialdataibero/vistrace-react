import { afterEach, describe, expect, it, vi } from "vitest";
import {
  DEFAULT_UI_THEME,
  UI_THEME_BOOT_SCRIPT,
  UI_THEME_STORAGE_KEY,
  applyUiTheme,
  currentUiTheme,
  readStoredUiTheme,
  storeUiTheme,
  subscribeUiTheme,
} from "./uiTheme";

const root = () => document.documentElement;

afterEach(() => {
  window.localStorage.clear();
  root().removeAttribute("data-vt-theme");
});

/** Runs the <head> script with a fake localStorage that holds `stored`. */
function runBootScript(stored: string | null) {
  const fakeStorage = { getItem: (key: string) => (key === UI_THEME_STORAGE_KEY ? stored : null) };
  new Function("localStorage", "document", UI_THEME_BOOT_SCRIPT)(fakeStorage, document);
}

describe("the default look", () => {
  it("is the greyscale theme: the app starts with it on (rule 5 of the owner's request)", () => {
    expect(DEFAULT_UI_THEME).toBe("mono");
  });

  it("is what the boot script sets when the device stored nothing, so the first paint is already grey", () => {
    runBootScript(null);
    expect(root().getAttribute("data-vt-theme")).toBe("mono");
    expect(currentUiTheme()).toBe("mono");
  });

  it("the stored «color» still wins over the default", () => {
    root().setAttribute("data-vt-theme", "mono"); // what the server renders
    runBootScript("color");
    expect(root().hasAttribute("data-vt-theme")).toBe(false);
  });
});

describe("UI_THEME_BOOT_SCRIPT", () => {
  it("turns greyscale on when mono is stored", () => {
    runBootScript("mono");
    expect(root().getAttribute("data-vt-theme")).toBe("mono");
  });

  it("removes the attribute when color is stored", () => {
    root().setAttribute("data-vt-theme", "mono");
    runBootScript("color");
    expect(root().hasAttribute("data-vt-theme")).toBe(false);
  });

  it("uses the default when nothing (or something invalid) is stored", () => {
    runBootScript(null);
    expect(root().getAttribute("data-vt-theme")).toBe("mono");
    root().removeAttribute("data-vt-theme");
    runBootScript("purple");
    expect(root().getAttribute("data-vt-theme")).toBe("mono");
  });

  it("does not throw when the storage is blocked and leaves the server's attribute alone", () => {
    root().setAttribute("data-vt-theme", "mono");
    const blocked = {
      getItem: () => {
        throw new Error("blocked");
      },
    };
    expect(() => new Function("localStorage", "document", UI_THEME_BOOT_SCRIPT)(blocked, document)).not.toThrow();
    expect(root().getAttribute("data-vt-theme")).toBe("mono");
  });

  it("is built from the key and the default", () => {
    expect(UI_THEME_BOOT_SCRIPT).toContain(JSON.stringify(UI_THEME_STORAGE_KEY));
    expect(UI_THEME_BOOT_SCRIPT).toContain(JSON.stringify(DEFAULT_UI_THEME));
  });
});

describe("apply / read / store", () => {
  it("applies and reads the attribute", () => {
    applyUiTheme("mono");
    expect(root().getAttribute("data-vt-theme")).toBe("mono");
    expect(currentUiTheme()).toBe("mono");
    applyUiTheme("color");
    expect(root().hasAttribute("data-vt-theme")).toBe(false);
    expect(currentUiTheme()).toBe("color");
  });

  it("stores and reads only valid values", () => {
    expect(readStoredUiTheme()).toBeNull();
    storeUiTheme("color");
    expect(window.localStorage.getItem(UI_THEME_STORAGE_KEY)).toBe("color");
    expect(readStoredUiTheme()).toBe("color");
    window.localStorage.setItem(UI_THEME_STORAGE_KEY, "sepia");
    expect(readStoredUiTheme()).toBeNull();
  });

  it("survives a storage that throws", () => {
    const get = vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    const set = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    expect(readStoredUiTheme()).toBeNull();
    expect(() => storeUiTheme("mono")).not.toThrow();
    get.mockRestore();
    set.mockRestore();
  });
});

describe("subscribeUiTheme", () => {
  const dispatch = (key: string | null, newValue: string | null) =>
    window.dispatchEvent(new StorageEvent("storage", { key, newValue }));

  it("follows a change made in another tab and tells the switch", () => {
    const onChange = vi.fn();
    const unsubscribe = subscribeUiTheme(onChange);
    dispatch(UI_THEME_STORAGE_KEY, "mono");
    expect(root().getAttribute("data-vt-theme")).toBe("mono");
    expect(onChange).toHaveBeenLastCalledWith("mono");
    dispatch(UI_THEME_STORAGE_KEY, "color");
    expect(root().hasAttribute("data-vt-theme")).toBe(false);
    expect(onChange).toHaveBeenLastCalledWith("color");
    dispatch(UI_THEME_STORAGE_KEY, null);
    expect(onChange).toHaveBeenLastCalledWith(DEFAULT_UI_THEME);
    unsubscribe();
  });

  it("ignores other keys", () => {
    const onChange = vi.fn();
    const unsubscribe = subscribeUiTheme(onChange);
    dispatch("vt-ui:sidebar-collapsed", "1");
    expect(onChange).not.toHaveBeenCalled();
    unsubscribe();
  });

  it("stops listening after unsubscribe", () => {
    const onChange = vi.fn();
    const unsubscribe = subscribeUiTheme(onChange);
    unsubscribe();
    dispatch(UI_THEME_STORAGE_KEY, "mono");
    expect(onChange).not.toHaveBeenCalled();
    expect(root().hasAttribute("data-vt-theme")).toBe(false);
  });
});
