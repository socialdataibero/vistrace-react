import { useSyncExternalStore } from "react";
import { formatCombo, isMacPlatform } from "@/lib/shortcutsCatalog";

const subscribe = () => () => undefined;

/**
 * "⌘↩" on Mac, "Ctrl+Intro" elsewhere: the run shortcut of the code steps, in the platform's own words.
 * The server snapshot is the non-Mac text, so hydration agrees and the client then adopts the real platform.
 */
export function useRunShortcutLabel(): string {
  const isMac = useSyncExternalStore(subscribe, isMacPlatform, () => false);
  return formatCombo(["Mod", "Enter"], isMac);
}
