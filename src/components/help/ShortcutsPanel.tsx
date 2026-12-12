"use client";

import { Fragment } from "react";
import { t } from "@/i18n";
import { GESTURES, SHORTCUT_GROUPS, formatKeyToken } from "@/lib/shortcutsCatalog";

const KBD_CLASS =
  "inline-flex min-w-6 items-center justify-center rounded border border-border-strong bg-surface-subtle px-1.5 py-0.5 font-mono text-[11px] font-medium text-ink";

/** Arrow keys read better side by side ("↑ ↓ ← →") than separated by "o". */
function isArrowSet(combos: string[][]): boolean {
  return combos.length > 1 && combos.every((combo) => combo.length === 1 && combo[0].startsWith("Arrow"));
}

function Combo({ keys, isMac }: { keys: string[]; isMac: boolean }) {
  return (
    <span className="inline-flex items-center gap-1">
      {keys.map((token, index) => (
        <Fragment key={`${token}-${index}`}>
          {index > 0 && (
            <span aria-hidden="true" className="text-ink-subtle">
              +
            </span>
          )}
          <kbd className={KBD_CLASS}>{formatKeyToken(token, isMac)}</kbd>
        </Fragment>
      ))}
    </span>
  );
}

/** Keyboard shortcuts and mouse/trackpad gestures, rendered separately from src/lib/shortcutsCatalog.ts. */
export default function ShortcutsPanel({ isMac }: { isMac: boolean }) {
  return (
    <div className="space-y-6">
      <p className="text-sm text-ink-secondary">{t("help.shortcuts.intro")}</p>

      <section aria-labelledby="vt-help-keyboard">
        <h3 id="vt-help-keyboard" className="mb-3 text-base font-semibold text-ink">
          {t("help.shortcuts.keyboardHeading")}
        </h3>
        <div className="space-y-5">
          {SHORTCUT_GROUPS.map((group) => (
            <div key={group.id}>
              <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-muted">{group.title}</h4>
              <dl className="space-y-1.5">
                {group.shortcuts.map((shortcut) => (
                  <div key={shortcut.id} className="flex items-center justify-between gap-4">
                    <dt className="text-sm text-ink-secondary">{shortcut.label}</dt>
                    <dd className="m-0 flex flex-wrap items-center justify-end gap-x-2 gap-y-1">
                      {shortcut.combos.map((combo, index) => (
                        <Fragment key={combo.join("+")}>
                          {index > 0 && !isArrowSet(shortcut.combos) && (
                            <span className="text-xs text-ink-muted">{t("help.shortcuts.alternativeSeparator")}</span>
                          )}
                          <Combo keys={combo} isMac={isMac} />
                        </Fragment>
                      ))}
                    </dd>
                  </div>
                ))}
              </dl>
            </div>
          ))}
        </div>
      </section>

      <section aria-labelledby="vt-help-assistant">
        <h3 id="vt-help-assistant" className="mb-1 text-base font-semibold text-ink">
          {t("help.shortcuts.assistantHeading")}
        </h3>
        <p className="mb-3 text-sm text-ink-muted">{t("help.shortcuts.assistantIntro")}</p>
        <dl className="space-y-1.5">
          <div className="flex items-center justify-between gap-4">
            <dt className="text-sm text-ink-secondary">{t("help.shortcuts.assistantSend")}</dt>
            <dd className="m-0">
              <Combo keys={["Enter"]} isMac={isMac} />
            </dd>
          </div>
          <div className="flex items-center justify-between gap-4">
            <dt className="text-sm text-ink-secondary">{t("help.shortcuts.assistantNewLine")}</dt>
            <dd className="m-0">
              <Combo keys={["Shift", "Enter"]} isMac={isMac} />
            </dd>
          </div>
        </dl>
      </section>

      <section aria-labelledby="vt-help-gestures">
        <h3 id="vt-help-gestures" className="mb-1 text-base font-semibold text-ink">
          {t("help.shortcuts.gesturesHeading")}
        </h3>
        <p className="mb-3 text-sm text-ink-muted">{t("help.shortcuts.gesturesIntro")}</p>
        <ul className="m-0 list-none space-y-3 p-0">
          {GESTURES.map((gesture) => (
            <li key={gesture.id}>
              <p className="m-0 text-sm font-medium text-ink">{gesture.label}</p>
              <p className="m-0 text-sm text-ink-secondary">{gesture.gesture}</p>
              {gesture.keyboardAlternative && (
                <p className="m-0 text-sm text-ink-muted">
                  {t("help.shortcuts.keyboardAlternative", { alternative: gesture.keyboardAlternative })}
                </p>
              )}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
