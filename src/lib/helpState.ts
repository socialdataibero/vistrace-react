import { createStore, useStore } from "@/lib/createStore";

export type HelpTab = "primeros-pasos" | "tipos-de-paso" | "atajos" | "preguntas";

interface HelpState {
  open: boolean;
  tab: HelpTab;
}

const helpStore = createStore<HelpState>(() => ({ open: false, tab: "primeros-pasos" }));

export function openHelp(tab: HelpTab = "primeros-pasos") {
  helpStore.setState({ open: true, tab });
}

export function closeHelp() {
  helpStore.setState({ open: false });
}

export function useHelpStore<S>(selector: (state: HelpState) => S): S {
  return useStore(helpStore, selector);
}
