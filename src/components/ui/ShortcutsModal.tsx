"use client";

import { useState } from "react";
import HelpDialog from "@/components/help/HelpDialog";
import type { HelpTab } from "@/lib/helpState";

interface Props {
  onClose: () => void;
}

/** Kept for the existing `shortcutsModalOpen` flag: it is the help dialog opened on "Atajos y gestos". */
export default function ShortcutsModal({ onClose }: Props) {
  const [tab, setTab] = useState<HelpTab>("atajos");
  return <HelpDialog tab={tab} onTabChange={setTab} onClose={onClose} />;
}
