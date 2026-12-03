"use client";

import { IconContext } from "react-icons";

const DECORATIVE = { attr: { "aria-hidden": "true", focusable: "false" } } as const;

/** Marks every react-icons SVG as decorative; the control that holds the icon carries the accessible name (SDI-139 a11y #6). */
export default function DecorativeIcons({ children }: { children: React.ReactNode }) {
  return <IconContext.Provider value={DECORATIVE as React.ComponentProps<typeof IconContext.Provider>["value"]}>{children}</IconContext.Provider>;
}
