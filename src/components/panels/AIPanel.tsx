"use client";

import { apiFetch } from "@/lib/session";

import React, { memo, useId, useState, useRef, useEffect, useLayoutEffect, type RefObject } from "react";
import { t, tp } from "@/i18n";
import { displayPageName } from "@/i18n/display";
import { humanizeError } from "@/lib/errorMessages";
import { buildAIGraphContextNodes, normalizeAIGraphPlan, AIGraphPlan } from "@/lib/aiGraph";
import { buildCodeChartContext } from "@/lib/aiCodeChartContext";
import { getCodeChartReport } from "@/components/nodes/chart/sandbox/codeChartReports";
import { APP_ICONS } from "@/lib/iconography";
import { canvasStoreApi } from "@/stores/canvasStore";
import { useUIStore } from "@/stores/uiStore";
import { dataStoreApi, useDataStore } from "@/stores/dataStore";
import { dagStoreApi, useDagStore } from "@/stores/dagStore";
import { getToken } from "@/stores/authStore";
import { assistantProviderName, chatErrorMessage } from "@/lib/aiSettings";
import {
  checkProposal,
  describeProposal,
  factualSummary,
  overclaims,
  proposalHistoryText,
  type ProposalItem,
  type ProposalOutcome,
  type ProposalSnapshot,
} from "@/lib/aiProposal";
import { formatCombo, isMacPlatform } from "@/lib/shortcutsCatalog";
import { useAssistantSettings } from "@/hooks/useAssistantSettings";
import AISettingsDialog from "@/components/panels/AISettingsDialog";
import Dialog from "@/components/ui/Dialog";
import IconButton from "@/components/ui/IconButton";
import Tooltip from "@/components/ui/Tooltip";
import VisuallyHidden from "@/components/ui/VisuallyHidden";

/** A change the assistant wants to make; nothing is applied until the person chooses «Permitir». */
interface Proposal {
  /** From a counter of the panel, starting at 1. */
  id: number;
  /** The normalized plan, passed as is to onApplyPlan. */
  plan: AIGraphPlan;
  /** The model's reply: sent back only once the plan is applied; shown meanwhile under a fixed line that says nothing changed yet. */
  reply: string;
  snapshot: ProposalSnapshot;
  /** Lines of the card, computed once when the answer arrives. */
  items: ProposalItem[];
  outcome: ProposalOutcome;
  /** outdated: the reason; failed: the error (already translated). */
  detail?: string;
  /** Only while waiting: why «Permitir» did not apply yet. */
  hint?: { token: number; text: string };
}

interface ChatMessage {
  role: "user" | "assistant";
  /** What the bubble shows. With a proposal: "" until it is allowed. */
  content: string;
  proposal?: Proposal;
}

/** What the model reads for a message: a proposal that was not applied never claims it was. */
function requestText(message: ChatMessage): string {
  const p = message.proposal;
  if (!p) return message.content;
  if (p.outcome === "allowed") return message.content;
  return proposalHistoryText(p.outcome, p.items, p.detail);
}

/** The history in the shape the server accepts: only role and content. */
const toRequestMessages = (list: ChatMessage[]) => list.map((m) => ({ role: m.role, content: requestText(m) }));

/** The discreet line of a proposal that is no longer waiting (allowed has its own line under the reply). */
function statusLine(p: Proposal): string {
  const count = p.items.length;
  switch (p.outcome) {
    case "applying":
      return tp("ai.panel.proposal.applying", count);
    case "rejected":
      return tp("ai.panel.proposal.rejected", count);
    case "outdated":
      return tp("ai.panel.proposal.outdated", count, { reason: p.detail ?? "" });
    case "failed":
      return tp("ai.panel.proposal.failed", count, { detail: p.detail ?? "", undo: formatCombo(["Mod", "Z"], isMacPlatform()) });
    default:
      return tp("ai.panel.proposal.dismissed", count);
  }
}

/** The AI endpoint answered with an HTTP error; `status` lets the panel tell "not available" from other failures. */
class AIRequestError extends Error {
  constructor(message: string, readonly status: number, readonly code?: string) {
    super(message);
  }
}

/** What the toolbar shows while the panel is hidden or minimized. */
export type AIAssistantStatus = "idle" | "working" | "unread" | "waiting";

interface Props {
  onApplyPlan: (plan: AIGraphPlan) => Promise<string[]>;
  /** false hides the assistant without losing the conversation (default true). */
  open?: boolean;
  /** true shows a one-line bar instead of the conversation (default false). */
  minimized?: boolean;
  onMinimizedChange?: (minimized: boolean) => void;
  /** Default: the store's toggleAIPanel. */
  onClose?: () => void;
  onStatusChange?: (status: AIAssistantStatus) => void;
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

const RestoreIcon = APP_ICONS.restore;
const NewConversationIcon = APP_ICONS.newConversation;
const SendIcon = APP_ICONS.send;
const ModelIcon = APP_ICONS.assistantModel;
const ChevronDownIcon = APP_ICONS.chevronDown;

/** Keeps the selected step in `targetRef` without re-rendering the panel when the selection changes; renders nothing. */
function SelectedStepTracker({ targetRef }: { targetRef: RefObject<string | null> }) {
  const selectedNodeId = useUIStore((s) => s.selectedNodeId);
  useLayoutEffect(() => {
    targetRef.current = selectedNodeId;
  }, [targetRef, selectedNodeId]);
  return null;
}

/**
 * The conversation lives here and only here: it survives minimizing, closing and focus / presentation mode
 * because CanvasApp keeps this component mounted. It is never stored (shared computers).
 */
function AIPanel({ onApplyPlan, open = true, minimized = false, onMinimizedChange, onClose, onStatusChange }: Props) {
  const toggleAIPanel = useUIStore((s) => s.toggleAIPanel);
  // Read when a message is sent; kept by SelectedStepTracker so a selection change does not re-render the panel.
  const selectedNodeIdRef = useRef<string | null>(null);
  const tables = useDataStore((s) => s.tables);
  // Only the number of steps: the panel stays mounted while hidden and must not re-render on every step change.
  const nodeCount = useDagStore((s) => Object.keys(s.nodes).length);

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [contextExpanded, setContextExpanded] = useState(false);
  const [tokenCount, setTokenCount] = useState(0);
  const [unread, setUnread] = useState(false);
  const [confirmingReset, setConfirmingReset] = useState(false);
  const [announcement, setAnnouncement] = useState<{ token: number; text: string } | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const panelRef = useRef<HTMLElement>(null);
  const restoreRef = useRef<HTMLButtonElement>(null);
  const pendingFocusRef = useRef<"restore" | "prompt" | null>(null);
  const expandedRef = useRef(false);
  const mountedRef = useRef(true);
  const requestRef = useRef<AbortController | null>(null);
  const statusChangeRef = useRef(onStatusChange);
  const settings = useAssistantSettings(open);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const modelButtonRef = useRef<HTMLButtonElement>(null);
  // The current settings, read when a chat request ends (they may have loaded or changed while it ran).
  const settingsViewRef = useRef(settings.view);
  const proposalIdRef = useRef(0);
  const hintTokenRef = useRef(0);
  // Id of the proposal already being decided: a second click does nothing.
  const decidingRef = useRef<number | null>(null);

  const expanded = open && !minimized;
  // Seeing the conversation clears the unseen answer.
  if (expanded && unread) setUnread(false);
  const waitingProposal = messages.findLast((m) => m.proposal?.outcome === "waiting")?.proposal ?? null;
  const applying = messages.some((m) => m.proposal?.outcome === "applying");
  const busy = loading || applying;
  const status: AIAssistantStatus = busy ? "working" : waitingProposal ? "waiting" : unread ? "unread" : "idle";

  useLayoutEffect(() => {
    expandedRef.current = expanded;
    statusChangeRef.current = onStatusChange;
    settingsViewRef.current = settings.view;
  });

  useEffect(() => {
    statusChangeRef.current?.(status);
  }, [status]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      requestRef.current?.abort();
    };
  }, []);

  // Auto-scroll to bottom (also when the conversation is shown again)
  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, loading, expanded]);

  // Focus after minimizing or restoring from the bar, once the parent has switched the view.
  useEffect(() => {
    const pending = pendingFocusRef.current;
    if (!pending) return;
    pendingFocusRef.current = null;
    (pending === "restore" ? restoreRef.current : inputRef.current)?.focus();
  });

  // The prompt grows with its content up to the CSS max-height, and shrinks back after sending.
  useLayoutEffect(() => {
    const box = inputRef.current;
    if (!box) return;
    box.style.height = "auto";
    if (box.scrollHeight > 0) box.style.height = `${box.scrollHeight + box.offsetHeight - box.clientHeight}px`;
  }, [input, expanded]);

  const announce = (text: string) => setAnnouncement((prev) => ({ token: (prev?.token ?? 0) + 1, text }));

  /** `proposal`: the answer is a change that waits for permission. */
  const answerArrived = (proposal = false) => {
    if (!expandedRef.current) {
      setUnread(true);
      announce(t(proposal ? "ai.panel.proposal.arrivedHidden" : "ai.panel.answerArrived"));
      return;
    }
    if (proposal) announce(t("ai.panel.proposal.arrived"));
    // Never pull focus away from the canvas or a step.
    const active = document.activeElement;
    if (!active || active === document.body || panelRef.current?.contains(active)) inputRef.current?.focus();
  };

  const sendMessage = async () => {
    const text = input.trim();
    if (!text || busy) return;

    const controller = new AbortController();
    requestRef.current = controller;
    const stale = () => controller.signal.aborted || !mountedRef.current;

    const newMessage: ChatMessage = { role: "user", content: text };
    // A proposal still waiting is not applied: writing another message leaves it as it was.
    const base = messages.map((m) =>
      m.proposal?.outcome === "waiting" ? { ...m, proposal: { ...m.proposal, outcome: "dismissed" as const, hint: undefined } } : m,
    );
    const updatedMessages = [...base, newMessage];
    setMessages(updatedMessages);
    setInput("");
    setLoading(true);

    try {
      const { nodes, edges } = dagStoreApi.getState();
      const sentPageId = canvasStoreApi.getState().currentPageId;
      const existingNodeContext = buildAIGraphContextNodes(nodes, sentPageId, edges);
      const codeContext = buildCodeChartContext({
        nodes,
        edges,
        contextNodes: existingNodeContext,
        selectedNodeId: selectedNodeIdRef.current,
        getReport: getCodeChartReport,
      });
      const payload = JSON.stringify({
        messages: toRequestMessages(updatedMessages),
        context: {
          tables: tables.map((table) => ({
            name: table.name,
            columns: table.columns.map((c) => ({ name: c.name, type: c.type })),
          })),
          nodeCount: Object.keys(nodes).length,
          existingNodes: existingNodeContext.map((node) => {
            const extra = codeContext.extras.get(node.nodeId);
            return {
              ref: node.ref,
              type: node.type,
              status: node.status,
              summary: node.summary,
              columns: codeContext.feederColumns.get(node.nodeId) ?? node.columns,
              ...(extra ? { kind: extra.kind, drawState: extra.drawState, ...(extra.code !== undefined ? { code: extra.code } : {}) } : {}),
            };
          }),
        },
      });

      let res: Response | null = null;
      let lastError: unknown = null;

      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          res = await apiFetch(`${process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3000/api"}/ai/chat`, {
            method: "POST",
            headers: { "Content-Type": "application/json", ...(getToken() ? { Authorization: `Bearer ${getToken()}` } : {}) },
            cache: "no-store",
            body: payload,
            signal: controller.signal,
          });
          break;
        } catch (err) {
          if (stale()) return;
          lastError = err;
          if (attempt === 0) {
            await wait(700);
            if (stale()) return;
            continue;
          }
        }
      }
      if (stale()) return;

      if (!res) {
        throw lastError instanceof Error
          ? lastError
          : new Error(t("ai.panel.connection"));
      }

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        if (stale()) return;
        throw new AIRequestError(err.error || `HTTP ${res.status}`, res.status, typeof err.code === "string" ? err.code : undefined);
      }

      const data = await res.json();
      if (stale()) return;
      const normalizedPlan = normalizeAIGraphPlan(data.plan, tables, existingNodeContext);
      const notes = normalizedPlan?.warnings ? [...normalizedPlan.warnings] : [];

      // The model writes its reply as if the plan were applied: when every step was dropped, it claims too much.
      const allStepsDropped =
        Array.isArray(data.plan?.nodes) && data.plan.nodes.length > 0 && normalizedPlan !== null && normalizedPlan.nodes.length === 0;
      const assistantReply = allStepsDropped
        ? t("ai.plan.summaryNone")
        : typeof data.reply === "string" && data.reply.trim()
          ? data.reply.trim()
          : normalizedPlan?.summary ?? t("ai.panel.emptyReply");

      if (normalizedPlan && normalizedPlan.nodes.length > 0) {
        // Nothing changes until «Permitir»: the card lists what would change, read from the canvas as it is now.
        const { nodes: nowNodes, edges: nowEdges } = dagStoreApi.getState();
        const page = canvasStoreApi.getState().pages.find((p) => p.id === sentPageId);
        const { items, snapshot } = describeProposal(normalizedPlan, {
          nodes: nowNodes,
          edges: nowEdges,
          sentNodes: nodes,
          pageId: sentPageId,
          pageName: page ? displayPageName(page.name) : "",
          selectedNodeId: selectedNodeIdRef.current,
        });
        const proposal: Proposal = {
          id: ++proposalIdRef.current,
          plan: normalizedPlan,
          reply: assistantReply,
          snapshot,
          items,
          outcome: "waiting",
        };
        setMessages((prev) => [...prev, { role: "assistant", content: "", proposal }]);
      } else {
        const assistantMessage =
          notes.length > 0
            ? `${assistantReply}\n\n${t("ai.panel.notes")}\n${notes.map((note) => `- ${note}`).join("\n")}`
            : assistantReply;
        setMessages((prev) => [...prev, { role: "assistant", content: assistantMessage }]);
      }
      if (data.usage) {
        setTokenCount((prev) => prev + data.usage.input_tokens + data.usage.output_tokens);
      }
      answerArrived(Boolean(normalizedPlan && normalizedPlan.nodes.length > 0));
    } catch (err) {
      if (stale()) return;
      const networkError = err instanceof TypeError && /fetch/i.test(err.message);
      // A known error code from the server says what to fix; the settings may have changed meanwhile.
      const coded = err instanceof AIRequestError ? chatErrorMessage(err.code, settingsViewRef.current?.canEdit) : null;
      if (coded !== null) settings.reload();
      let message: string;
      if (coded !== null) {
        message = coded;
      } else if (networkError) {
        message = t("ai.panel.connection");
      } else if (err instanceof AIRequestError && (err.status >= 500 || err.status === 404)) {
        // The service is down or not configured (for example no API key on the server).
        message = t("ai.panel.unavailable");
      } else {
        const human = humanizeError(err);
        message = human.detail ? `${human.title} ${human.detail}` : human.title;
      }

      setMessages((prev) => [
        ...prev,
        { role: "assistant", content: message },
      ]);
      answerArrived();
    } finally {
      if (!stale()) setLoading(false);
    }
  };

  /** Changes one proposal, found by its id (never by position). */
  const updateProposal = (id: number, change: Partial<Proposal>, content?: string) =>
    setMessages((prev) =>
      prev.map((m) =>
        m.proposal?.id === id
          ? { ...m, ...(content !== undefined ? { content } : {}), proposal: { ...m.proposal, ...change } }
          : m,
      ),
    );

  const allowProposal = async (id: number) => {
    if (decidingRef.current === id) return;
    const p = messages.find((m) => m.proposal?.id === id)?.proposal;
    if (!p || p.outcome !== "waiting") return;
    decidingRef.current = id;

    const { nodes, edges } = dagStoreApi.getState();
    const { currentPageId, pages } = canvasStoreApi.getState();
    const check = checkProposal(p, {
      nodes,
      edges,
      pageId: currentPageId,
      pages,
      tables: dataStoreApi.getState().tables,
      selectedNodeId: selectedNodeIdRef.current,
    });
    if (!check.ok && !check.final) {
      // One click fixes it (go back to the page, select a step): it keeps waiting and focus stays on «Permitir».
      updateProposal(id, { hint: { token: ++hintTokenRef.current, text: check.hint } });
      decidingRef.current = null;
      return;
    }
    // Before the buttons disappear.
    inputRef.current?.focus();
    if (!check.ok) {
      updateProposal(id, { outcome: "outdated", detail: check.reason, hint: undefined });
      return;
    }

    updateProposal(id, { outcome: "applying", hint: undefined });
    try {
      const applyWarnings = await onApplyPlan(p.plan);
      if (!mountedRef.current) return;
      const notes = [...p.plan.warnings, ...applyWarnings];
      const first = overclaims(p.plan.warnings) ? factualSummary(p.plan) : p.reply;
      const content =
        notes.length > 0 ? `${first}\n\n${t("ai.panel.notes")}\n${notes.map((note) => `- ${note}`).join("\n")}` : first;
      updateProposal(id, { outcome: "allowed" }, content);
      if (!expandedRef.current) {
        setUnread(true);
        announce(t("ai.panel.proposal.allowedHidden"));
      }
    } catch (err) {
      if (!mountedRef.current) return;
      const human = humanizeError(err);
      updateProposal(id, { outcome: "failed", detail: human.detail ? `${human.title} ${human.detail}` : human.title });
      if (!expandedRef.current) {
        setUnread(true);
        announce(t("ai.panel.proposal.failedHidden"));
      }
    }
  };

  const rejectProposal = (id: number) => {
    if (decidingRef.current === id) return;
    const p = messages.find((m) => m.proposal?.id === id)?.proposal;
    if (!p || p.outcome !== "waiting") return;
    decidingRef.current = id;
    inputRef.current?.focus();
    updateProposal(id, { outcome: "rejected", hint: undefined });
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key !== "Enter" || e.shiftKey) return;
    if (e.nativeEvent.isComposing || e.keyCode === 229) return;
    // Also while waiting or with a blank draft: nothing is sent and no line break is added.
    e.preventDefault();
    // A held Enter: «Rechazar» moves focus here in the same keydown, and the draft must not go with it.
    if (e.repeat) return;
    void sendMessage();
  };

  const minimize = () => {
    pendingFocusRef.current = "restore";
    onMinimizedChange?.(true);
  };

  const restore = () => {
    pendingFocusRef.current = "prompt";
    onMinimizedChange?.(false);
  };

  const close = () => {
    announce(t("ai.panel.closedKept"));
    (onClose ?? toggleAIPanel)();
  };

  const startNewConversation = () => {
    setMessages([]);
    setTokenCount(0);
    setUnread(false);
    setContextExpanded(false);
    announce(t("ai.panel.newConversationDone"));
  };

  const headingId = useId();
  const contextId = useId();
  const hintId = useId();
  const idBase = useId();
  const greeting = tables.length > 0 ? tp("ai.panel.greetingTables", tables.length) : t("ai.panel.greeting");
  const barStatus = busy
    ? t("ai.panel.thinking")
    : waitingProposal
      ? t("ai.panel.waiting")
      : unread
        ? t("ai.panel.unread")
        : null;
  const settingsView = settings.view;
  // `env`: the account has no model of its own and uses the server's one.
  const modelText = settingsView?.active
    ? t(settingsView.source === "env" ? "ai.panel.modelRowServer" : "ai.panel.modelRow", {
        model: settingsView.active.model,
        provider: assistantProviderName(settingsView.active.provider),
      })
    : t("ai.panel.modelNone");

  /** The assistant's own words about a proposal that was not applied: never when the plan was cut down (they would claim too much). */
  const proposalReply = (p: Proposal) => (overclaims(p.plan.warnings) ? "" : p.reply);

  const renderProposal = (p: Proposal, content: string) => {
    if (p.outcome === "allowed") {
      return (
        <>
          {content}
          <p className="m-0 mt-1 text-[11px] text-ink-muted">{tp("ai.panel.proposal.allowed", p.items.length)}</p>
        </>
      );
    }
    if (p.outcome === "failed") return <p className="m-0 text-[11px] text-ink-muted">{statusLine(p)}</p>;
    const waiting = p.outcome === "waiting" || p.outcome === "applying";
    const reply = proposalReply(p);
    const lead = (
      <>
        <p className="m-0">{t(waiting ? "ai.panel.proposal.notYet" : "ai.panel.proposal.wasProposed")}</p>
        {reply ? <p className="m-0 mt-1">{reply}</p> : null}
      </>
    );
    if (p.outcome !== "waiting") {
      return (
        <>
          {lead}
          <p className="m-0 mt-1 text-[11px] text-ink-muted">{statusLine(p)}</p>
        </>
      );
    }
    const headingId = `${idBase}-p${p.id}`;
    return (
      <div role="group" aria-labelledby={headingId}>
        {lead}
        <p id={headingId} className="m-0 mt-1">{tp("ai.panel.proposal.heading", p.items.length)}</p>
        <ul className="m-0 mt-1 list-disc space-y-1 pl-4">
          {p.items.map((item) => {
            const summaryId = `${headingId}-c${item.key}`;
            return (
              <li key={item.key}>
                {item.text}
                {item.runsInBrowser ? <p className="m-0 mt-1 font-semibold">{t("ai.panel.proposal.runsInBrowser")}</p> : null}
                {item.code ? (
                  <details className="mt-1">
                    <summary id={summaryId} className="cursor-pointer text-[11px] text-ink-muted">
                      {item.code.label}
                    </summary>
                    <pre
                      // A scrolling box must be reachable with Tab to scroll it with the keyboard.
                      // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
                      tabIndex={0}
                      role="group"
                      aria-labelledby={summaryId}
                      className="mt-1 max-h-32 overflow-auto whitespace-pre-wrap break-words rounded-md border border-gray-200 bg-gray-50 px-3 py-2 font-mono text-[11px] text-ink-secondary"
                    >
                      {item.code.text}
                    </pre>
                  </details>
                ) : null}
              </li>
            );
          })}
        </ul>
        <div className="mt-2 flex items-center gap-2">
          <button
            type="button"
            onClick={() => void allowProposal(p.id)}
            className="rounded-lg border border-border-strong px-3 py-1.5 text-xs font-medium text-ink hover:bg-slate-100"
          >
            {t("ai.panel.proposal.allow")}
          </button>
          <button
            type="button"
            onClick={() => rejectProposal(p.id)}
            className="rounded-lg border border-border-strong px-3 py-1.5 text-xs font-medium text-ink hover:bg-slate-100"
          >
            {t("ai.panel.proposal.reject")}
          </button>
        </div>
        {p.hint ? (
          <p key={p.hint.token} className="m-0 mt-1 text-[11px] text-ink-muted">
            {p.hint.text}
          </p>
        ) : null}
      </div>
    );
  };

  return (
    <>
      <SelectedStepTracker targetRef={selectedNodeIdRef} />
      <VisuallyHidden role="status" aria-live="polite">
        {announcement ? <span key={announcement.token}>{announcement.text}</span> : null}
      </VisuallyHidden>

      {open && (
        <div className="vt-ai-panel">
          {minimized ? (
            <div className="panel vt-ai-bar flex items-center gap-1 p-1">
              <button
                ref={restoreRef}
                type="button"
                aria-expanded={false}
                onClick={restore}
                className="flex min-h-[37px] min-w-0 flex-1 items-center gap-2 rounded-md px-2 py-1 text-left hover:bg-slate-100"
              >
                <VisuallyHidden>{t("ai.panel.restorePrefix")}</VisuallyHidden>{" "}
                <span aria-hidden="true" className="text-ai-ink">✦</span>
                {/* Title and status in two lines: side by side they did not fit the bar and «Espera tu permiso» came out cut. */}
                <span className="flex min-w-0 flex-col leading-tight">
                  <span className="truncate text-xs font-semibold text-ink-secondary">{t("ai.panel.title")}</span>
                  {barStatus ? (
                    <>
                      {" "}
                      <span className="truncate text-[11px] text-ink-muted">{barStatus}</span>
                    </>
                  ) : null}
                </span>
                <RestoreIcon className="ml-auto h-4 w-4 shrink-0 text-ink-muted" aria-hidden="true" focusable="false" />
              </button>
              <IconButton label={t("ai.panel.close")} icon={APP_ICONS.close} onClick={close} />
            </div>
          ) : (
            <section ref={panelRef} aria-labelledby={headingId} className="panel vt-ai-chat flex flex-col">
              {/* Header */}
              <div className="flex items-center justify-between gap-2 border-b border-slate-200 px-3 py-2">
                <div className="flex min-w-0 items-center gap-2">
                  <span aria-hidden="true" className="text-ai-ink">✦</span>
                  <h2 id={headingId} className="m-0 truncate text-xs font-semibold text-ink-secondary">{t("ai.panel.title")}</h2>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  {messages.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setConfirmingReset(true)}
                      disabled={busy}
                      className="flex h-6 items-center gap-1 rounded-md px-1.5 text-[11px] font-medium text-ink-secondary hover:bg-slate-100 hover:text-ink disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <NewConversationIcon className="h-3.5 w-3.5" aria-hidden="true" focusable="false" />
                      {t("ai.panel.newConversation")}
                    </button>
                  )}
                  <IconButton size="sm" label={t("ai.panel.minimize")} icon={APP_ICONS.minimize} onClick={minimize} />
                  <IconButton size="sm" label={t("ai.panel.close")} icon={APP_ICONS.close} onClick={close} />
                </div>
              </div>

              {/* Model in use: opens «Configurar asistente» for every account except visitors */}
              {(settingsView !== null || settings.status !== "error") && (
                <div className="flex items-center gap-2 border-b border-slate-200 px-3 py-1">
                  {settingsView === null ? (
                    <p className="m-0 text-[11px] text-ink-muted">{t("ai.panel.modelLoading")}</p>
                  ) : settingsView.canEdit ? (
                    <Tooltip label={t("ai.panel.modelOpen")} mode="description">
                      <button
                        ref={modelButtonRef}
                        type="button"
                        onClick={() => setSettingsOpen(true)}
                        className="flex h-6 min-w-0 items-center gap-1 rounded-md px-1.5 text-[11px] font-medium text-ink-secondary hover:bg-slate-100 hover:text-ink"
                      >
                        <ModelIcon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" focusable="false" />
                        <span className="truncate">{modelText}</span>
                        <ChevronDownIcon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" focusable="false" />
                      </button>
                    </Tooltip>
                  ) : (
                    <p className="m-0 flex min-w-0 items-center gap-1 text-[11px] text-ink-muted">
                      <ModelIcon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" focusable="false" />
                      <span className="truncate">{modelText}</span>
                      <VisuallyHidden> {t("ai.panel.modelReadOnly")}</VisuallyHidden>
                    </p>
                  )}
                </div>
              )}

              {/* Chat area */}
              <div ref={scrollRef} className="vt-ai-log flex-1 overflow-y-auto p-3 space-y-3">
                {/* Greeting */}
                <p className="m-0 text-xs font-medium text-ink-muted">{greeting}</p>

                {/* No model connected: the composer stays enabled */}
                {settingsView?.source === "none" && (
                  <div className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-warning-ink">
                    {settingsView.canEdit ? (
                      <>
                        <p className="m-0">{t("ai.panel.notConnected")}</p>
                        <button
                          type="button"
                          onClick={() => setSettingsOpen(true)}
                          className="mt-1.5 flex h-6 items-center rounded-md px-1.5 text-[11px] font-semibold text-accent-ink hover:bg-accent-soft"
                        >
                          {t("ai.panel.configure")}
                        </button>
                      </>
                    ) : (
                      <p className="m-0">{t("ai.panel.notConnectedReadOnly")}</p>
                    )}
                  </div>
                )}

                {/* Context section */}
                {tables.length > 0 && (
                  <div className="rounded-lg border border-gray-100 bg-gray-50 text-xs">
                    <button
                      type="button"
                      onClick={() => setContextExpanded((v) => !v)}
                      aria-expanded={contextExpanded}
                      aria-controls={contextId}
                      className="flex items-center gap-1.5 w-full px-2.5 py-1.5 text-left text-ink-secondary hover:bg-gray-100 rounded-lg"
                    >
                      <span aria-hidden="true" className="text-[11px]">{contextExpanded ? "▾" : "▸"}</span>
                      <span className="font-medium">{t("ai.panel.context")}</span>
                    </button>
                    <div id={contextId} hidden={!contextExpanded} className="px-2.5 pb-2 space-y-1">
                      <div className="text-[11px] text-ink-muted">{tp("ai.panel.contextTables", tables.length)}</div>
                      {tables.slice(0, 5).map((table) => (
                        <div key={table.name} className="text-[11px] text-ink-secondary">
                          <span className="font-medium">{table.name}</span>
                          <span className="text-ink-muted"> ({tp("ai.panel.contextColumns", table.columns.length)})</span>
                        </div>
                      ))}
                      {tables.length > 5 && (
                        <div className="text-[11px] text-ink-muted">{t("ai.panel.contextMore", { count: tables.length - 5 })}</div>
                      )}
                      {nodeCount > 0 && (
                        <div className="text-[11px] text-ink-muted mt-1">{tp("ai.panel.contextSteps", nodeCount)}</div>
                      )}
                    </div>
                  </div>
                )}

                {/* Messages: a polite live region so new answers are announced */}
                <div role="log" aria-live="polite" aria-relevant="additions" aria-label={t("ai.panel.messagesLabel")} className="space-y-3">
                  {messages.map((msg, i) => (
                    <div key={i} className={`flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}>
                      {msg.role === "user" ? (
                        <div className="chat-bubble-user whitespace-pre-wrap break-words">
                          <span className="sr-only">{t("ai.panel.userSaid")} </span>
                          {msg.content}
                        </div>
                      ) : (
                        <div className="chat-bubble-ai whitespace-pre-wrap break-words">
                          <span className="sr-only">{t("ai.panel.assistantSaid")} </span>
                          {msg.proposal ? renderProposal(msg.proposal, msg.content) : msg.content}
                        </div>
                      )}
                    </div>
                  ))}

                  {/* Thinking indicator */}
                  {loading && (
                    <div className="flex justify-start">
                      <div className="thinking-indicator">
                        <span aria-hidden="true" className="text-ai-ink">✦</span>
                        <span className="text-[11px]">{t("ai.panel.thinking")}</span>
                        <div aria-hidden="true" className="flex gap-1 ml-1">
                          <div className="thinking-dot" />
                          <div className="thinking-dot" />
                          <div className="thinking-dot" />
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Usage of this conversation */}
              {tokenCount > 0 && (
                <div className="px-3 py-2 border-t border-slate-200">
                  <p className="m-0 text-[11px] leading-4 text-ink-muted">{t("ai.panel.tokens", { count: tokenCount })}</p>
                </div>
              )}

              {/* Input: never disabled, so people can write the next question while waiting */}
              <div className="px-3 pb-3">
                <div className="vt-ai-composer flex flex-col overflow-hidden rounded-lg border border-border-strong focus-within:border-accent-strong">
                  <textarea
                    ref={inputRef}
                    data-vt-ai-input=""
                    rows={3}
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    onKeyDown={handleKeyDown}
                    aria-label={t("ai.panel.inputLabel")}
                    aria-describedby={hintId}
                    placeholder={t("ai.panel.inputPlaceholder")}
                    className="vt-ai-input block w-full min-w-0 border-0 bg-transparent px-3 py-2 text-ink placeholder:text-ink-subtle"
                  />
                  <div className="flex justify-end px-1.5 pb-1.5">
                  <Tooltip label={t("ai.panel.send")}>
                    <button
                      type="button"
                      onClick={() => {
                        void sendMessage();
                        inputRef.current?.focus();
                      }}
                      disabled={busy || !input.trim()}
                      aria-label={t("ai.panel.send")}
                      className="flex h-8 w-8 items-center justify-center rounded-md bg-accent-strong text-white hover:bg-accent-strong-hover transition-colors disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-ink-subtle"
                    >
                      <SendIcon className="h-4 w-4" aria-hidden="true" focusable="false" />
                    </button>
                  </Tooltip>
                  </div>
                </div>
                <p id={hintId} className="m-0 mt-1 text-[11px] leading-4 text-ink-muted">{t("ai.panel.inputHint")}</p>
              </div>

              <Dialog
                open={confirmingReset}
                type="confirm"
                confirmTone="danger"
                title={t("ai.panel.newConversationTitle")}
                message={t("ai.panel.newConversationMessage")}
                confirmLabel={t("ai.panel.newConversationConfirm")}
                cancelLabel={t("common.actions.cancel")}
                onConfirm={startNewConversation}
                onClose={() => setConfirmingReset(false)}
                returnFocusRef={inputRef}
              />

              <AISettingsDialog
                open={settingsOpen}
                onClose={() => setSettingsOpen(false)}
                view={settingsView}
                loadFailed={settings.status === "error"}
                onRetry={settings.reload}
                onSaved={(view, message) => {
                  settings.setView(view);
                  announce(message);
                }}
                returnFocusRef={modelButtonRef}
              />
            </section>
          )}
        </div>
      )}
    </>
  );
}

export default memo(AIPanel);
