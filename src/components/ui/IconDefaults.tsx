"use client";

import type { ReactNode } from "react";
import { IconContext } from "react-icons";

// Module-level constant keeps the context value stable. Per-icon props win over these attrs, so a
// meaningful icon opts out with aria-hidden={false} role="img" aria-label="…".
const DECORATIVE_ICONS = { attr: { "aria-hidden": true, focusable: "false" } } satisfies IconContext;

/** Makes every react-icons <svg> decorative by default (mounted once in the root layout). */
export default function IconDefaults({ children }: { children: ReactNode }) {
  return <IconContext.Provider value={DECORATIVE_ICONS}>{children}</IconContext.Provider>;
}
