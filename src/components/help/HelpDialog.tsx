"use client";

import { useId, useMemo, useRef, type KeyboardEvent } from "react";
import { FiX } from "react-icons/fi";
import ModalShell from "@/components/ui/ModalShell";
import { t } from "@/i18n";
import type { HelpTab } from "@/lib/helpState";
import {
  HELP_TABS,
  detectIsMac,
  getAssistantConcepts,
  getExtraConcepts,
  getFaqItems,
  getGettingStartedSteps,
  getHelpTabLabel,
  getStepTypeGlossary,
} from "@/lib/helpContent";
import { formatKeyToken } from "@/lib/shortcutsCatalog";
import ShortcutsPanel from "./ShortcutsPanel";

const KBD_CLASS =
  "inline-flex min-w-6 items-center justify-center rounded border border-border-strong bg-surface-subtle px-1.5 py-0.5 font-mono text-[11px] font-medium text-ink";

export interface HelpDialogProps {
  onClose: () => void;
  /** Selected tab; the caller owns the state (the help store, or local state in ShortcutsModal). */
  tab: HelpTab;
  onTabChange: (tab: HelpTab) => void;
}

function GettingStarted({ isMac }: { isMac: boolean }) {
  const steps = getGettingStartedSteps();
  const undo = `${formatKeyToken("Mod", isMac)}+Z`;
  return (
    <div className="space-y-4">
      <p className="text-sm text-ink-secondary">{t("help.gettingStarted.intro")}</p>
      <ol className="mx-0 mt-0 list-none space-y-4 p-0">
        {steps.map((step, index) => (
          <li key={step.id} className="flex gap-3">
            <span
              aria-hidden="true"
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-accent-strong text-sm font-semibold text-white"
            >
              {index + 1}
            </span>
            <div className="min-w-0">
              <h3 className="m-0 text-sm font-semibold text-ink">{step.title}</h3>
              <p className="m-0 mt-0.5 text-sm text-ink-secondary">{step.body}</p>
            </div>
          </li>
        ))}
      </ol>
      <p className="rounded-lg bg-accent-soft px-3 py-2 text-sm text-accent-strong-hover">
        {t("help.gettingStarted.tip", { undo })}
      </p>
    </div>
  );
}

function StepTypes() {
  const glossary = getStepTypeGlossary();
  const extras = getExtraConcepts();
  const assistant = getAssistantConcepts();
  return (
    <div className="space-y-5">
      <p className="text-sm text-ink-secondary">{t("help.stepTypes.intro")}</p>
      <ul className="mx-0 mt-0 list-none space-y-3 p-0">
        {glossary.map(({ key, label, description, icon: Icon, shortcut }) => (
          <li key={key} className="flex items-start gap-3">
            <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-accent-soft text-accent-strong-hover">
              <Icon size={17} />
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <h3 className="m-0 text-sm font-semibold text-ink">{label}</h3>
                {shortcut && (
                  <span className="text-xs text-ink-muted">
                    {t("help.stepTypes.shortcutLabel")}{" "}
                    <kbd className={KBD_CLASS}>{shortcut}</kbd>
                  </span>
                )}
              </div>
              <p className="m-0 text-sm text-ink-secondary">{description}</p>
            </div>
          </li>
        ))}
      </ul>
      <div>
        <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-muted">{t("help.stepTypes.moreHeading")}</h3>
        <ul className="m-0 list-none space-y-2 p-0">
          {extras.map((item) => (
            <li key={item.id}>
              <p className="m-0 text-sm font-semibold text-ink">{item.title}</p>
              <p className="m-0 text-sm text-ink-secondary">{item.body}</p>
            </li>
          ))}
        </ul>
      </div>
      <div>
        <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-muted">{t("help.stepTypes.assistantHeading")}</h3>
        <ul className="m-0 list-none space-y-2 p-0">
          {assistant.map((item) => (
            <li key={item.id}>
              <p className="m-0 text-sm font-semibold text-ink">{item.title}</p>
              <p className="m-0 text-sm text-ink-secondary">{item.body}</p>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

function Faq() {
  const items = getFaqItems();
  return (
    <div className="space-y-4">
      <p className="text-sm text-ink-secondary">{t("help.faq.intro")}</p>
      <dl className="m-0 space-y-4">
        {items.map((item) => (
          <div key={item.id}>
            <dt className="text-sm font-semibold text-ink">{item.title}</dt>
            <dd className="m-0 mt-0.5 text-sm text-ink-secondary">{item.body}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

export default function HelpDialog({ onClose, tab, onTabChange }: HelpDialogProps) {
  const uid = useId();
  const titleId = `${uid}-title`;
  const selectedTabRef = useRef<HTMLButtonElement>(null);
  const tabRefs = useRef<Partial<Record<HelpTab, HTMLButtonElement | null>>>({});
  const isMac = useMemo(() => detectIsMac(), []);
  const tabId = (id: HelpTab) => `${uid}-tab-${id}`;
  const panelId = (id: HelpTab) => `${uid}-panel-${id}`;

  const moveTo = (index: number) => {
    const next = HELP_TABS[(index + HELP_TABS.length) % HELP_TABS.length];
    onTabChange(next);
    tabRefs.current[next]?.focus();
  };

  const onTabKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    switch (event.key) {
      case "ArrowRight":
        moveTo(index + 1);
        break;
      case "ArrowLeft":
        moveTo(index - 1);
        break;
      case "Home":
        moveTo(0);
        break;
      case "End":
        moveTo(HELP_TABS.length - 1);
        break;
      default:
        return;
    }
    event.preventDefault();
  };

  return (
    <ModalShell open onClose={onClose} labelledBy={titleId} initialFocusRef={selectedTabRef} className="w-full max-w-3xl">
      <div className="sticky top-0 z-10 border-b border-slate-200 bg-surface">
        <div className="flex items-center justify-between px-5 pt-4">
          <h2 id={titleId} className="m-0 text-lg font-semibold text-ink">
            {t("help.dialog.title")}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={t("help.dialog.close")}
            className="inline-flex h-8 w-8 items-center justify-center rounded-md text-ink-muted hover:bg-slate-100 hover:text-ink"
          >
            <FiX size={18} />
          </button>
        </div>
        <div role="tablist" aria-label={t("help.dialog.tabsLabel")} className="flex gap-1 overflow-x-auto px-4 pt-2">
          {HELP_TABS.map((id, index) => {
            const selected = id === tab;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                id={tabId(id)}
                aria-selected={selected}
                aria-controls={panelId(id)}
                tabIndex={selected ? 0 : -1}
                ref={(node) => {
                  tabRefs.current[id] = node;
                  if (selected) selectedTabRef.current = node;
                }}
                onClick={() => onTabChange(id)}
                onKeyDown={(event) => onTabKeyDown(event, index)}
                className={
                  selected
                    ? "shrink-0 whitespace-nowrap border-b-2 border-chosen-strong px-3 py-2 text-sm font-semibold text-chosen-ink"
                    : "shrink-0 whitespace-nowrap border-b-2 border-transparent px-3 py-2 text-sm font-medium text-ink-muted hover:text-ink"
                }
              >
                {getHelpTabLabel(id)}
              </button>
            );
          })}
        </div>
      </div>
      {HELP_TABS.map((id) => (
        <div
          key={id}
          role="tabpanel"
          id={panelId(id)}
          aria-labelledby={tabId(id)}
          hidden={id !== tab}
          tabIndex={0}
          className="min-h-[20rem] px-5 py-4"
        >
          {id === tab && (
            <>
              {id === "primeros-pasos" && <GettingStarted isMac={isMac} />}
              {id === "tipos-de-paso" && <StepTypes />}
              {id === "atajos" && <ShortcutsPanel isMac={isMac} />}
              {id === "preguntas" && <Faq />}
            </>
          )}
        </div>
      ))}
    </ModalShell>
  );
}
