"use client";

import { useEffect, useId, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode, type RefObject } from "react";
import Dialog from "@/components/ui/Dialog";
import IconButton from "@/components/ui/IconButton";
import ModalShell from "@/components/ui/ModalShell";
import VisuallyHidden from "@/components/ui/VisuallyHidden";
import { t, tp, type MessageKey } from "@/i18n";
import {
  AI_PROVIDER_IDS,
  AI_PROVIDER_OPTIONS,
  AISettingsRequestError,
  removeAISettings,
  saveAISettings,
  settingsErrorMessage,
  testAIConnection,
  type AIProviderId,
  type AIProviderOption,
  type AISaveInput,
  type AISettingsView,
  type AITestInput,
} from "@/lib/aiSettings";
import { APP_ICONS } from "@/lib/iconography";
import { cn } from "@/lib/utils";

interface AISettingsDialogProps {
  open: boolean;
  onClose: () => void;
  /** What the panel already knows (null while loading). */
  view: AISettingsView | null;
  /** After save or remove; `message` is the text to announce. */
  onSaved: (view: AISettingsView, message: string) => void;
  returnFocusRef?: RefObject<HTMLElement | null>;
  /** The panel could not load the settings. */
  loadFailed?: boolean;
  /** Asks the panel to load the settings again. */
  onRetry?: () => void;
}

type Phase = "idle" | "testing" | "saving" | "removing";
type TestState =
  | { status: "untested" }
  | { status: "testing" }
  | { status: "connected"; models: { id: string; label: string }[] }
  | { status: "failed" };
/** Where the error line is shown and which field it describes. */
type ErrorField = "address" | "key" | "connection" | "model" | "maxOutput" | "general";
type Reasoning = "" | "low" | "medium" | "high";

const REASONING_VALUES: readonly Reasoning[] = ["", "low", "medium", "high"];
const MAX_OUTPUT_MIN = 256;
const MAX_OUTPUT_MAX = 21333;

const KIND_ICONS = {
  cloud: APP_ICONS.providerCloud,
  local: APP_ICONS.providerLocal,
  other: APP_ICONS.providerOther,
} as const;

const CONNECTION_CODES = new Set([
  "invalid_address",
  "blocked_address",
  "unreachable",
  "key_required",
  "saved_key_mismatch",
  "key_unreadable",
]);

// 16px on small or touch screens so iOS does not zoom on focus (same rule as `.vt-ai-input`).
const inputClass =
  "w-full rounded-lg border border-border-strong bg-surface px-3 py-2 text-sm text-ink max-md:text-base [@media(pointer:coarse)]:text-base placeholder:text-ink-subtle focus:border-accent-strong disabled:cursor-not-allowed disabled:bg-surface-subtle disabled:text-ink-muted";
const labelClass = "mb-1 block text-xs font-semibold text-ink-secondary";
const helperClass = "mt-1 text-xs text-ink-muted";
const legendClass = "mb-2 p-0 text-xs font-semibold text-ink";
const linkButtonClass = "rounded-sm text-xs font-medium text-accent-ink underline underline-offset-2 hover:no-underline";
const errorClass = "m-0 mt-2 text-xs font-medium text-danger-ink";
const cancelClass = "rounded-lg px-3 py-1.5 text-sm text-ink-secondary transition-colors hover:bg-slate-200";

function isProviderId(value: string | undefined | null): value is AIProviderId {
  return !!value && (AI_PROVIDER_IDS as readonly string[]).includes(value);
}

function initialProvider(view: AISettingsView): AIProviderId {
  if (view.saved) return view.saved.provider;
  if (isProviderId(view.active?.provider)) return view.active.provider;
  return "anthropic";
}

function savedFor(view: AISettingsView, provider: AIProviderId) {
  return view.saved && view.saved.provider === provider ? view.saved : null;
}

function initialAddress(view: AISettingsView, provider: AIProviderId): string {
  const option = AI_PROVIDER_OPTIONS[provider];
  if (!option.editableAddress) return "";
  return savedFor(view, provider)?.baseUrl ?? option.defaultAddress;
}

function requestErrorMessage(err: unknown): string {
  if (err instanceof AISettingsRequestError) {
    if (err.status === 403) return t("ai.settings.errors.forbidden_account");
    if (err.status === 429) return t("ai.settings.errors.too_many_requests");
    return settingsErrorMessage(err.code);
  }
  return settingsErrorMessage(undefined);
}

function isAbort(err: unknown): boolean {
  return err instanceof DOMException && err.name === "AbortError";
}

/** «Configurar asistente»: provider, connection test, model and advanced options. Mounted content only while open. */
export default function AISettingsDialog(props: AISettingsDialogProps) {
  if (!props.open) return null;
  return <AISettingsDialogContent {...props} />;
}

function AISettingsDialogContent({ onClose, view, onSaved, returnFocusRef, loadFailed, onRetry }: AISettingsDialogProps) {
  const id = useId();
  const titleId = `${id}-title`;
  const introId = `${id}-intro`;
  const [busy, setBusy] = useState(false);
  // Initial focus goes to the checked provider (not the close button, whose tooltip would cover the header).
  const checkedRadioRef = useRef<HTMLInputElement>(null);
  const showsForm = !!view && view.canEdit;
  const showedForm = useRef(showsForm);
  useEffect(() => {
    // The form appeared after the loading text: ModalShell already placed focus, so move it here.
    if (showsForm && !showedForm.current) checkedRadioRef.current?.focus({ preventScroll: true });
    showedForm.current = showsForm;
  }, [showsForm]);
  const requestClose = () => {
    if (!busy) onClose();
  };

  let body;
  if (!view) {
    body = (
      <StatusBody onCancel={requestClose}>
        {loadFailed ? (
          <div className="flex flex-wrap items-center gap-2">
            <p role="alert" className="m-0 text-sm text-danger-ink">{t("ai.settings.loadError")}</p>
            {onRetry && (
              <button
                type="button"
                onClick={onRetry}
                className="rounded-lg border border-border-strong px-3 py-1.5 text-xs font-medium text-ink hover:bg-slate-100"
              >
                {t("ai.settings.retry")}
              </button>
            )}
          </div>
        ) : (
          <p role="status" className="m-0 text-sm text-ink-muted">{t("ai.settings.loading")}</p>
        )}
      </StatusBody>
    );
  } else if (!view.canEdit) {
    body = (
      <StatusBody onCancel={requestClose}>
        <p role="alert" className="m-0 text-sm text-danger-ink">{t("ai.settings.errors.forbidden_account")}</p>
      </StatusBody>
    );
  } else {
    body = <SettingsForm view={view} checkedRadioRef={checkedRadioRef} onBusyChange={setBusy} onCancel={requestClose} onClose={onClose} onSaved={onSaved} />;
  }

  return (
    <ModalShell
      open
      onClose={requestClose}
      closeOnBackdrop={!busy}
      labelledBy={titleId}
      describedBy={introId}
      returnFocusRef={returnFocusRef}
      initialFocusRef={checkedRadioRef}
      className="w-full max-w-xl"
    >
      <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-5 py-4">
        <div className="min-w-0">
          <h2 id={titleId} className="m-0 text-sm font-semibold text-ink">{t("ai.settings.title")}</h2>
          <p id={introId} className="mt-0.5 text-xs text-ink-muted">{t("ai.settings.intro")}</p>
        </div>
        <IconButton label={t("ai.settings.close")} icon={APP_ICONS.close} size="sm" onClick={requestClose} />
      </div>
      {body}
    </ModalShell>
  );
}

function StatusBody({ children, onCancel }: { children: ReactNode; onCancel: () => void }) {
  return (
    <>
      <div className="px-5 py-6">{children}</div>
      <div className="flex justify-end gap-2 border-t border-slate-200 bg-surface-subtle px-5 py-3">
        <button type="button" onClick={onCancel} className={cancelClass}>
          {t("ai.settings.cancel")}
        </button>
      </div>
    </>
  );
}

interface SettingsFormProps {
  view: AISettingsView;
  /** Set on the checked provider radio (the window's initial focus). */
  checkedRadioRef: RefObject<HTMLInputElement | null>;
  onBusyChange: (busy: boolean) => void;
  /** Cancel (ignored while a request is in flight). */
  onCancel: () => void;
  /** Closes unconditionally (after a successful save or removal). */
  onClose: () => void;
  onSaved: (view: AISettingsView, message: string) => void;
}

function SettingsForm({ view, checkedRadioRef, onBusyChange, onCancel, onClose, onSaved }: SettingsFormProps) {
  const id = useId();
  const ids = {
    address: `${id}-address`,
    key: `${id}-key`,
    keyLink: `${id}-key-link`,
    savedKey: `${id}-saved-key`,
    model: `${id}-model`,
    modelHint: `${id}-model-hint`,
    noModels: `${id}-no-models`,
    advanced: `${id}-advanced`,
    maxOutput: `${id}-max-output`,
    maxOutputHint: `${id}-max-output-hint`,
    reasoning: `${id}-reasoning`,
    reasoningHint: `${id}-reasoning-hint`,
    removeHint: `${id}-remove-hint`,
    localNote: `${id}-local-note`,
    error: `${id}-error`,
    radioGroup: `${id}-provider`,
  };

  const firstProvider = initialProvider(view);
  const [provider, setProvider] = useState<AIProviderId>(firstProvider);
  const [address, setAddress] = useState(() => initialAddress(view, firstProvider));
  const [apiKey, setApiKey] = useState("");
  const [replaceKey, setReplaceKey] = useState(false);
  const [test, setTest] = useState<TestState>({ status: "untested" });
  const [announceKey, setAnnounceKey] = useState(0);
  const [manual, setManual] = useState(false);
  const [model, setModel] = useState(() => savedFor(view, firstProvider)?.model ?? "");
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [maxOutput, setMaxOutput] = useState(() => (view.saved?.maxOutputTokens != null ? String(view.saved.maxOutputTokens) : ""));
  const [reasoning, setReasoning] = useState<Reasoning>(() => {
    const saved = view.saved?.reasoningEffort ?? "";
    return (REASONING_VALUES as readonly string[]).includes(saved) ? (saved as Reasoning) : "";
  });
  const [phase, setPhaseState] = useState<Phase>("idle");
  const [error, setError] = useState<{ message: string; field: ErrorField } | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);

  const testAbort = useRef<AbortController | null>(null);
  const mounted = useRef(true);
  const pendingFocus = useRef<"test" | "submit" | "remove" | "replace" | "key" | "model" | "maxOutput" | null>(null);
  const testButtonRef = useRef<HTMLButtonElement>(null);
  const addressRef = useRef<HTMLInputElement>(null);
  const keyRef = useRef<HTMLInputElement>(null);
  const modelRef = useRef<HTMLSelectElement & HTMLInputElement>(null);
  const maxOutputRef = useRef<HTMLInputElement>(null);
  const removeButtonRef = useRef<HTMLButtonElement>(null);
  const submitRef = useRef<HTMLButtonElement>(null);
  const replaceButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      testAbort.current?.abort();
    };
  }, []);

  // Moves focus after the render that shows the target (a swapped model field, a re-enabled test button).
  useEffect(() => {
    const target = pendingFocus.current;
    if (!target) return;
    pendingFocus.current = null;
    if (target === "test" || target === "submit" || target === "remove") {
      // A disabled button lost focus while the request ran; give it back only if nothing else took it.
      const active = document.activeElement;
      if (!active || active === document.body) {
        ({ test: testButtonRef, submit: submitRef, remove: removeButtonRef })[target].current?.focus();
      }
    } else {
      ({ key: keyRef, replace: replaceButtonRef, model: modelRef, maxOutput: maxOutputRef })[target].current?.focus();
    }
  });

  const setPhase = (next: Phase) => {
    setPhaseState(next);
    onBusyChange(next !== "idle");
  };

  const option: AIProviderOption = AI_PROVIDER_OPTIONS[provider];
  const saved = savedFor(view, provider);
  const savedKeyUsable = !!saved && saved.hasKey && saved.keyReadable;
  const usingSavedKey = savedKeyUsable && !replaceKey;
  const showKeyInput = !usingSavedKey;
  const typedKey = apiKey.trim();
  const models = test.status === "connected" ? test.models : null;
  const options = models ?? (saved?.model ? [{ id: saved.model, label: saved.model }] : []);
  const noModels = models !== null && models.length === 0;
  const isManual = manual || noModels;
  const isLocal = option.kind === "local";
  const busy = phase !== "idle";

  const baseModel = (p: AIProviderId) => savedFor(view, p)?.model ?? "";

  /** Any change to the connection invalidates the last test. */
  const resetTest = (nextProvider: AIProviderId) => {
    testAbort.current?.abort();
    testAbort.current = null;
    if (phase === "testing") setPhase("idle");
    if (test.status !== "untested") setAnnounceKey((k) => k + 1);
    setTest({ status: "untested" });
    setError(null);
    if (!manual) setModel(baseModel(nextProvider));
  };

  const changeProvider = (next: AIProviderId) => {
    if (next === provider) return;
    setManual(false);
    resetTest(next);
    setModel(baseModel(next));
    setProvider(next);
    setAddress(initialAddress(view, next));
    setApiKey("");
    setReplaceKey(false);
  };

  const changeAddress = (value: string) => {
    setAddress(value);
    resetTest(provider);
  };

  const changeKey = (value: string) => {
    setApiKey(value);
    resetTest(provider);
  };

  const chooseReplace = (replace: boolean) => {
    setReplaceKey(replace);
    setApiKey("");
    resetTest(provider);
    pendingFocus.current = replace ? "key" : "replace";
  };

  const fail = (message: string, field: ErrorField, focus?: HTMLElement | null) => {
    setError({ message, field });
    if (focus) focus.focus();
  };

  const runTest = async () => {
    if (busy) return;
    if (option.editableAddress && !address.trim()) {
      fail(t("ai.settings.needAddress"), "address", addressRef.current);
      return;
    }
    if (option.keyRequired && !typedKey && !usingSavedKey) {
      fail(t("ai.settings.needKey"), "key", keyRef.current);
      return;
    }
    const input: AITestInput = { provider };
    if (option.editableAddress) input.baseUrl = address.trim();
    if (showKeyInput && typedKey) input.apiKey = typedKey;
    else if (usingSavedKey) input.useSavedKey = true;

    const controller = new AbortController();
    testAbort.current?.abort();
    testAbort.current = controller;
    setError(null);
    setTest({ status: "testing" });
    setAnnounceKey((k) => k + 1);
    setPhase("testing");
    try {
      const result = await testAIConnection(input, controller.signal);
      if (!mounted.current || controller.signal.aborted) return;
      if (result.ok) {
        setTest({ status: "connected", models: result.models });
        if (result.models.length > 0 && !manual) {
          setModel((current) => (result.models.some((m) => m.id === current) ? current : result.models[0].id));
        }
      } else {
        setTest({ status: "failed" });
        const field: ErrorField =
          result.code === "invalid_address" || result.code === "blocked_address" ? "address" : "connection";
        setError({ message: settingsErrorMessage(result.code), field });
      }
    } catch (err) {
      if (!mounted.current || controller.signal.aborted || isAbort(err)) return;
      setTest({ status: "failed" });
      setError({ message: requestErrorMessage(err), field: "connection" });
    }
    if (testAbort.current === controller) testAbort.current = null;
    setAnnounceKey((k) => k + 1);
    pendingFocus.current = "test";
    setPhase("idle");
  };

  const connectionUnchanged = (): boolean => {
    if (!saved) return false;
    if (option.editableAddress && address.trim() !== (saved.baseUrl ?? "")) return false;
    return saved.hasKey ? usingSavedKey : !typedKey;
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    if (test.status !== "connected" && !connectionUnchanged()) {
      fail(t("ai.settings.needTest"), "connection", testButtonRef.current);
      return;
    }
    const chosenModel = model.trim();
    if (!chosenModel) {
      fail(t("ai.settings.needModel"), "model", modelRef.current);
      return;
    }
    const limit = maxOutput.trim();
    if (limit) {
      const value = Number(limit);
      if (!/^\d+$/.test(limit) || value < MAX_OUTPUT_MIN || value > MAX_OUTPUT_MAX) {
        setAdvancedOpen(true);
        setError({ message: t("ai.settings.maxOutputInvalid"), field: "maxOutput" });
        pendingFocus.current = "maxOutput";
        return;
      }
    }

    const input: AISaveInput = { provider, model: chosenModel };
    if (showKeyInput && typedKey) input.apiKey = typedKey;
    else if (usingSavedKey) input.useSavedKey = true;
    if (option.editableAddress) input.baseUrl = address.trim();
    if (limit) input.maxOutputTokens = Number(limit);
    if (provider === "openai" && reasoning) input.reasoningEffort = reasoning;

    const shown = options.find((m) => m.id === chosenModel)?.label ?? chosenModel;
    setError(null);
    setPhase("saving");
    try {
      const next = await saveAISettings(input);
      if (!mounted.current) return;
      setPhase("idle");
      onSaved(next, t("ai.settings.saved", { model: shown }));
      onClose();
    } catch (err) {
      if (!mounted.current) return;
      setPhase("idle");
      const code = err instanceof AISettingsRequestError && err.status !== 403 ? err.code : undefined;
      const field: ErrorField =
        code === "model_required"
          ? "model"
          : code === "invalid_address" || code === "blocked_address"
            ? option.editableAddress ? "address" : "connection"
            : code && CONNECTION_CODES.has(code)
              ? "connection"
              : "general";
      setError({ message: requestErrorMessage(err), field });
      pendingFocus.current = "submit";
    }
  };

  const remove = async () => {
    if (busy) return;
    setError(null);
    setPhase("removing");
    try {
      const next = await removeAISettings();
      if (!mounted.current) return;
      setPhase("idle");
      onSaved(next, t("ai.settings.removed"));
      onClose();
    } catch (err) {
      if (!mounted.current) return;
      setPhase("idle");
      setError({ message: requestErrorMessage(err), field: "general" });
      pendingFocus.current = "remove";
    }
  };

  const toggleManual = () => {
    if (isManual) {
      setManual(false);
      if (!options.some((m) => m.id === model)) setModel(options[0]?.id ?? "");
    } else {
      setManual(true);
    }
    pendingFocus.current = "model";
  };

  /** Enter in the address or key field runs the test instead of submitting the form. */
  const testOnEnter = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key !== "Enter") return;
    event.preventDefault();
    void runTest();
  };

  const errorFor = (...fields: ErrorField[]) => (error && fields.includes(error.field) ? error : null);
  const describedBy = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(" ") || undefined;
  const errorLine = (...fields: ErrorField[]) => {
    const current = errorFor(...fields);
    return current ? (
      <p id={ids.error} role="alert" className={errorClass}>
        {current.message}
      </p>
    ) : null;
  };

  const statusText =
    test.status === "testing"
      ? t("ai.settings.statusTesting")
      : test.status === "connected"
        ? tp("ai.settings.statusConnected", test.models.length)
        : test.status === "failed"
          ? t("ai.settings.statusFailed")
          : t("ai.settings.statusUntested");
  const badgeClass =
    test.status === "connected"
      ? "bg-slate-100 text-success-ink"
      : test.status === "failed"
        ? "bg-red-50 text-danger-ink"
        : "bg-slate-100 text-ink-secondary";

  const addressError = !!errorFor("address");
  const keyError = !!errorFor("key");
  const modelError = !!errorFor("model");
  const maxOutputError = !!errorFor("maxOutput");

  return (
    <form noValidate onSubmit={submit}>
      <div className="flex flex-col gap-5 px-5 py-4">
        {/* 1 · Proveedor */}
        <fieldset className="m-0 min-w-0 border-0 p-0">
          <legend className={legendClass}>{t("ai.settings.stepProvider")}</legend>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {AI_PROVIDER_IDS.map((pid) => {
              const Icon = KIND_ICONS[AI_PROVIDER_OPTIONS[pid].kind];
              const nameId = `${id}-${pid}-name`;
              const hintId = `${id}-${pid}-hint`;
              return (
                <label
                  key={pid}
                  className={cn(
                    "flex cursor-pointer items-start gap-2 rounded-lg border border-border-strong bg-surface p-2.5 transition-colors hover:bg-surface-subtle",
                    "has-[:checked]:border-chosen-strong has-[:checked]:bg-chosen-soft",
                    // Not by colour alone: the selected card gets a thicker border (padding keeps the size), Highlight in forced colours.
                    "has-[:checked]:border-2 has-[:checked]:p-[9px] forced-colors:has-[:checked]:border-[Highlight]",
                    "has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-focus",
                  )}
                >
                  <input
                    ref={provider === pid ? checkedRadioRef : undefined}
                    type="radio"
                    name={ids.radioGroup}
                    value={pid}
                    checked={provider === pid}
                    onChange={() => changeProvider(pid)}
                    onKeyDown={(event) => {
                      // Enter on a provider card must never save by accident.
                      if (event.key === "Enter") event.preventDefault();
                    }}
                    aria-labelledby={nameId}
                    aria-describedby={hintId}
                    className="sr-only"
                  />
                  <Icon className="mt-0.5 h-4 w-4 shrink-0 text-ink-secondary" aria-hidden="true" focusable="false" />
                  <span className="flex min-w-0 flex-col">
                    <span id={nameId} className="text-xs font-semibold text-ink">
                      {t(`ai.settings.providers.${pid}.name` as MessageKey)}
                    </span>
                    <span id={hintId} className="text-[11px] text-ink-muted">
                      {t(`ai.settings.providers.${pid}.hint` as MessageKey)}
                    </span>
                  </span>
                </label>
              );
            })}
          </div>
        </fieldset>

        {/* 2 · Conexión */}
        <fieldset className="m-0 flex min-w-0 flex-col gap-3 border-0 p-0">
          <legend className={legendClass}>{t("ai.settings.stepConnection")}</legend>

          {option.editableAddress && (
            <div>
              <label htmlFor={ids.address} className={labelClass}>{t("ai.settings.address")}</label>
              <input
                ref={addressRef}
                id={ids.address}
                type="url"
                inputMode="url"
                autoComplete="off"
                spellCheck={false}
                className={inputClass}
                value={address}
                placeholder={t("ai.settings.addressPlaceholder")}
                onChange={(e) => changeAddress(e.target.value)}
                onKeyDown={testOnEnter}
                aria-invalid={addressError || undefined}
                aria-describedby={describedBy(addressError && ids.error, isLocal && ids.localNote)}
              />
            </div>
          )}

          {usingSavedKey && saved ? (
            <div className="flex flex-wrap items-center gap-2">
              <p id={ids.savedKey} className="m-0 text-xs text-ink-secondary">
                {saved.keyHint ? t("ai.settings.savedKey", { hint: saved.keyHint }) : t("ai.settings.savedKeyNoHint")}
              </p>
              <button
                ref={replaceButtonRef}
                type="button"
                className={linkButtonClass}
                onClick={() => chooseReplace(true)}
                aria-describedby={ids.savedKey}
              >
                {t("ai.settings.replaceKey")}
              </button>
            </div>
          ) : (
            <div>
              {saved && saved.hasKey && !saved.keyReadable && (
                <p className="m-0 mb-2 text-xs font-medium text-danger-ink">{t("ai.settings.savedKeyUnreadable")}</p>
              )}
              <label htmlFor={ids.key} className={labelClass}>
                {option.keyRequired ? t("ai.settings.apiKey") : t("ai.settings.apiKeyOptional")}
              </label>
              <input
                ref={keyRef}
                id={ids.key}
                type="password"
                autoComplete="off"
                spellCheck={false}
                className={inputClass}
                value={apiKey}
                placeholder={t("ai.settings.apiKeyPlaceholder")}
                onChange={(e) => changeKey(e.target.value)}
                onKeyDown={testOnEnter}
                aria-invalid={keyError || undefined}
                aria-describedby={describedBy(keyError && ids.error)}
              />
              {(option.keyUrl || savedKeyUsable) && (
                <div className="mt-1 flex flex-wrap items-center gap-3">
                  {option.keyUrl && (
                    <a
                      href={option.keyUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded-sm text-xs font-medium text-accent-ink underline underline-offset-2 hover:no-underline"
                    >
                      {t("ai.settings.whereToGetKey")}
                      {" "}
                      <VisuallyHidden>{t("publish.success.newTab")}</VisuallyHidden>
                      <APP_ICONS.externalLink className="h-3 w-3" aria-hidden="true" focusable="false" />
                    </a>
                  )}
                  {savedKeyUsable && (
                    <button type="button" className={linkButtonClass} onClick={() => chooseReplace(false)}>
                      {t("ai.settings.keepSavedKey")}
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          <div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                ref={testButtonRef}
                type="button"
                onClick={() => void runTest()}
                disabled={busy}
                className="inline-flex items-center gap-1.5 rounded-lg border border-border-strong bg-surface px-3 py-1.5 text-xs font-medium text-ink transition-colors hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-60"
              >
                <APP_ICONS.testConnection
                  className={cn("h-3.5 w-3.5", test.status === "testing" && "motion-safe:animate-spin")}
                  aria-hidden="true"
                  focusable="false"
                />
                {test.status === "testing" ? t("ai.settings.statusTesting") : t("ai.settings.test")}
              </button>
              <span aria-hidden="true" className={cn("rounded-full px-2 py-0.5 text-[11px] font-medium", badgeClass)}>
                {statusText}
              </span>
              <VisuallyHidden role="status" aria-live="polite">
                <span key={announceKey}>{statusText}</span>
              </VisuallyHidden>
            </div>
            {errorLine("address", "key", "connection")}
          </div>

          {isLocal &&
            (view.privateHostsAllowed ? (
              <p id={ids.localNote} className="m-0 text-xs text-ink-muted">{t("ai.settings.localHint")}</p>
            ) : (
              <p id={ids.localNote} className="m-0 rounded-lg bg-amber-50 px-3 py-2 text-xs text-warning-ink">
                {t("ai.settings.localBlocked")}
              </p>
            ))}
        </fieldset>

        {/* 3 · Modelo */}
        <fieldset className="m-0 min-w-0 border-0 p-0">
          <legend className={legendClass}>{t("ai.settings.stepModel")}</legend>
          <label htmlFor={ids.model} className={labelClass}>{t("ai.settings.model")}</label>
          {isManual ? (
            <input
              ref={modelRef}
              id={ids.model}
              type="text"
              autoComplete="off"
              spellCheck={false}
              className={inputClass}
              value={model}
              placeholder={t("ai.settings.modelNamePlaceholder")}
              onChange={(e) => setModel(e.target.value)}
              aria-invalid={modelError || undefined}
              aria-describedby={describedBy(modelError && ids.error, noModels && ids.noModels, ids.modelHint)}
            />
          ) : (
            <select
              ref={modelRef}
              id={ids.model}
              className={inputClass}
              value={options.length > 0 ? model : ""}
              disabled={options.length === 0}
              onChange={(e) => setModel(e.target.value)}
              aria-invalid={modelError || undefined}
              aria-describedby={describedBy(modelError && ids.error, ids.modelHint)}
            >
              {options.length === 0 ? (
                <option value="">{t("ai.settings.modelPending")}</option>
              ) : (
                options.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label}
                  </option>
                ))
              )}
            </select>
          )}
          {noModels && (
            <p id={ids.noModels} className="m-0 mt-1 text-xs text-warning-ink">{t("ai.settings.noModels")}</p>
          )}
          {errorLine("model")}
          <p id={ids.modelHint} className={helperClass}>{t("ai.settings.modelHint")}</p>
          {!noModels && (
            <button type="button" className={cn(linkButtonClass, "mt-1")} onClick={toggleManual}>
              {isManual ? t("ai.settings.pickModel") : t("ai.settings.typeModel")}
            </button>
          )}
        </fieldset>

        {/* Opciones avanzadas */}
        <div>
          <button
            type="button"
            aria-expanded={advancedOpen}
            aria-controls={ids.advanced}
            onClick={() => setAdvancedOpen((v) => !v)}
            className="flex w-full items-center gap-1.5 rounded-md py-1 text-left text-xs font-medium text-ink-secondary hover:text-ink"
          >
            {advancedOpen ? (
              <APP_ICONS.chevronDown className="h-3.5 w-3.5 shrink-0" aria-hidden="true" focusable="false" />
            ) : (
              <APP_ICONS.chevronRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" focusable="false" />
            )}
            {t("ai.settings.advanced")}
          </button>
          <div id={ids.advanced} hidden={!advancedOpen} className="mt-2 flex flex-col gap-3 rounded-lg bg-surface-subtle p-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor={ids.maxOutput} className={labelClass}>{t("ai.settings.maxOutput")}</label>
                <input
                  ref={maxOutputRef}
                  id={ids.maxOutput}
                  type="number"
                  min={MAX_OUTPUT_MIN}
                  max={MAX_OUTPUT_MAX}
                  step={1}
                  inputMode="numeric"
                  className={inputClass}
                  value={maxOutput}
                  onChange={(e) => {
                    setMaxOutput(e.target.value);
                    if (error?.field === "maxOutput") setError(null);
                  }}
                  aria-invalid={maxOutputError || undefined}
                  aria-describedby={describedBy(maxOutputError && ids.error, ids.maxOutputHint)}
                />
                <p id={ids.maxOutputHint} className={helperClass}>{t("ai.settings.maxOutputHint")}</p>
                {errorLine("maxOutput")}
              </div>
              <div>
                <label htmlFor={ids.reasoning} className={labelClass}>{t("ai.settings.reasoning")}</label>
                <select
                  id={ids.reasoning}
                  className={inputClass}
                  value={reasoning}
                  disabled={provider !== "openai"}
                  onChange={(e) => setReasoning(e.target.value as Reasoning)}
                  aria-describedby={ids.reasoningHint}
                >
                  <option value="">{t("ai.settings.reasoningDefault")}</option>
                  <option value="low">{t("ai.settings.reasoningLow")}</option>
                  <option value="medium">{t("ai.settings.reasoningMedium")}</option>
                  <option value="high">{t("ai.settings.reasoningHigh")}</option>
                </select>
                <p id={ids.reasoningHint} className={helperClass}>{t("ai.settings.reasoningHint")}</p>
              </div>
            </div>
            {view.source === "saved" && (
              <div>
                <button
                  ref={removeButtonRef}
                  type="button"
                  onClick={() => setConfirmOpen(true)}
                  disabled={busy}
                  aria-describedby={ids.removeHint}
                  className="rounded-md px-2 py-1 text-xs font-medium text-danger-ink transition-colors hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {t("ai.settings.remove")}
                </button>
                <p id={ids.removeHint} className={helperClass}>{t("ai.settings.removeHint")}</p>
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="border-t border-slate-200 bg-surface-subtle px-5 py-3">
        <p className="m-0 flex items-start gap-2 text-xs text-ink-muted">
          <APP_ICONS.privacyLock className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" focusable="false" />
          <span>{t("ai.settings.privacy")}</span>
        </p>
        {errorLine("general")}
        <div className="mt-3 flex justify-end gap-2">
          <button type="button" onClick={onCancel} className={cancelClass}>
            {t("ai.settings.cancel")}
          </button>
          <button
            ref={submitRef}
            type="submit"
            disabled={busy}
            className="rounded-lg bg-accent-strong px-4 py-1.5 text-sm font-medium text-white transition-colors hover:bg-accent-strong-hover disabled:cursor-not-allowed disabled:opacity-60"
          >
            {phase === "saving" ? t("ai.settings.saving") : t("ai.settings.save")}
          </button>
        </div>
      </div>

      <Dialog
        open={confirmOpen}
        type="confirm"
        title={t("ai.settings.removeTitle")}
        message={t("ai.settings.removeMessage")}
        confirmLabel={t("ai.settings.removeConfirm")}
        cancelLabel={t("ai.settings.cancel")}
        confirmTone="danger"
        onConfirm={() => void remove()}
        onClose={() => setConfirmOpen(false)}
        returnFocusRef={removeButtonRef}
      />
    </form>
  );
}
