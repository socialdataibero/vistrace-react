"use client";

import { useId } from "react";
import { LuCloud, LuCloudOff, LuRefreshCw } from "react-icons/lu";
import { t } from "@/i18n";
import type { SaveStatus } from "@/hooks/useSaveStatus";
import { cn } from "@/lib/utils";

interface SaveStatusIndicatorProps {
  status: SaveStatus;
  className?: string;
}

const LABELS = {
  pending: "shell.saveStatus.pending",
  idle: "shell.saveStatus.saved",
  offline: "shell.saveStatus.offline",
} as const;

/**
 * Autosave status next to the title. It is readable on demand but is never a live region: the routine
 * "Guardando cambios…" cycle is not announced, and the connection transitions are announced once by
 * ConnectionNotice, which CanvasApp keeps mounted whatever the sidebar or chrome state is.
 */
export default function SaveStatusIndicator({ status, className }: SaveStatusIndicatorProps) {
  const descriptionId = useId();
  const offline = status === "offline";
  const Icon = offline ? LuCloudOff : status === "pending" ? LuRefreshCw : LuCloud;

  return (
    <span
      className={cn(
        "inline-flex min-w-0 items-center gap-1 text-[11px]",
        offline ? "font-medium text-warning-ink" : "text-ink-muted",
        className,
      )}
    >
      <Icon className="h-3 w-3 flex-shrink-0" aria-hidden="true" focusable="false" />
      <span aria-describedby={descriptionId} className={offline ? "min-w-0" : "truncate"} data-save-status={status}>
        {t(LABELS[status])}
      </span>
      <span id={descriptionId} hidden>
        {t("shell.saveStatus.description")}
      </span>
    </span>
  );
}

interface ConnectionNoticeProps {
  status: SaveStatus;
  /** True after the connection came back in this session. */
  reconnected?: boolean;
}

/**
 * The single polite live region for the connection transitions. While offline it is also a small visible
 * banner at the top center of the app (visible even with the sidebar collapsed, in the narrow drawer mode and
 * in focus mode); once the connection is back it only holds the screen-reader announcement.
 */
export function ConnectionNotice({ status, reconnected = false }: ConnectionNoticeProps) {
  const offline = status === "offline";
  return (
    <div role="status" aria-live="polite" className="vt-connection-notice" data-offline={offline ? "true" : undefined}>
      {offline ? (
        <span className="vt-connection-notice__banner">
          <LuCloudOff className="h-3.5 w-3.5 flex-shrink-0" aria-hidden="true" focusable="false" />
          {t("shell.saveStatus.offline")}
        </span>
      ) : reconnected ? (
        <span className="sr-only">{t("shell.saveStatus.reconnected")}</span>
      ) : null}
    </div>
  );
}
