"use client";

import { FiHelpCircle } from "react-icons/fi";
import IconButton from "@/components/ui/IconButton";
import { t } from "@/i18n";
import { closeHelp, openHelp, useHelpStore } from "@/lib/helpState";
import HelpDialog from "./HelpDialog";
import WelcomeDialog from "./WelcomeDialog";

/** Mount once. Renders the help dialog (driven by the help store) and, when allowed, the first-run welcome. */
export default function HelpCenter({ enableWelcome }: { enableWelcome: boolean }) {
  const open = useHelpStore((state) => state.open);
  const tab = useHelpStore((state) => state.tab);
  return (
    <>
      {open && <HelpDialog tab={tab} onTabChange={openHelp} onClose={closeHelp} />}
      {enableWelcome && <WelcomeDialog />}
    </>
  );
}

/** Persistent "Ayuda" button for the top-right cluster. */
export function HelpButton() {
  return (
    <IconButton
      label={t("help.button.label")}
      icon={FiHelpCircle}
      size="lg"
      shortcut="?"
      aria-haspopup="dialog"
      onClick={() => openHelp("primeros-pasos")}
      className="rounded-full bg-surface text-ink-secondary shadow-md ring-1 ring-slate-200 hover:bg-surface-subtle"
    />
  );
}
