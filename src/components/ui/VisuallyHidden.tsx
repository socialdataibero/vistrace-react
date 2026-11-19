import type { HTMLAttributes } from "react";
import { cn } from "@/lib/utils";

/** Text for screen readers only (keeps it in the accessibility tree, hides it visually). */
export default function VisuallyHidden({ className, ...props }: HTMLAttributes<HTMLSpanElement>) {
  return <span {...props} className={cn("sr-only", className)} />;
}
