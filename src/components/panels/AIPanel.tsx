"use client";

import { apiFetch } from "@/lib/session";

import React, { useId, useState, useRef, useEffect } from "react";
import { FiSend, FiX } from "react-icons/fi";
import { t, tp } from "@/i18n";
import { humanizeError } from "@/lib/errorMessages";
import { buildAIGraphContextNodes, normalizeAIGraphPlan, AIGraphPlan } from "@/lib/aiGraph";
import { useCanvasStore } from "@/stores/canvasStore";
import { useUIStore } from "@/stores/uiStore";
import { useDataStore } from "@/stores/dataStore";
import { useDagStore } from "@/stores/dagStore";
import { getToken } from "@/stores/authStore";

interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

/** The AI endpoint answered with an HTTP error; `status` lets the panel tell "not available" from other failures. */
class AIRequestError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

interface Props {
  onApplyPlan: (plan: AIGraphPlan) => Promise<string[]>;
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export default function AIPanel({ onApplyPlan }: Props) {
  const toggleAIPanel = useUIStore((s) => s.toggleAIPanel);
  const tables = useDataStore((s) => s.tables);
  const currentPageId = useCanvasStore((s) => s.currentPageId);
  const nodes = useDagStore((s) => s.nodes);

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [contextExpanded, setContextExpanded] = useState(false);
  const [tokenCount, setTokenCount] = useState(0);
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const nodeCount = Object.keys(nodes).length;
  const existingNodeContext = buildAIGraphContextNodes(nodes, currentPageId);

  // Auto-scroll to bottom
  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, loading]);

  const sendMessage = async () => {
    const text = input.trim();
    if (!text || loading) return;

    const newMessage: ChatMessage = { role: "user", content: text };
    const updatedMessages = [...messages, newMessage];
    setMessages(updatedMessages);
    setInput("");
    setLoading(true);

    try {
      const payload = JSON.stringify({
        messages: updatedMessages,
        context: {
          tables: tables.map((table) => ({
            name: table.name,
            columns: table.columns.map((c) => ({ name: c.name, type: c.type })),
          })),
          nodeCount,
          existingNodes: existingNodeContext.map((node) => ({
            ref: node.ref,
            type: node.type,
            status: node.status,
            summary: node.summary,
            columns: node.columns,
          })),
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
          });
          break;
        } catch (err) {
          lastError = err;
          if (attempt === 0) {
            await wait(700);
            continue;
          }
        }
      }

      if (!res) {
        throw lastError instanceof Error
          ? lastError
          : new Error(t("ai.panel.connection"));
      }

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new AIRequestError(err.error || `HTTP ${res.status}`, res.status);
      }

      const data = await res.json();
      const normalizedPlan = normalizeAIGraphPlan(data.plan, tables, existingNodeContext);
      const notes = normalizedPlan?.warnings ? [...normalizedPlan.warnings] : [];

      if (normalizedPlan && normalizedPlan.nodes.length > 0) {
        const applyWarnings = await onApplyPlan(normalizedPlan);
        notes.push(...applyWarnings);
      }

      const assistantReply =
        typeof data.reply === "string" && data.reply.trim()
          ? data.reply.trim()
          : normalizedPlan?.summary ?? t("ai.panel.emptyReply");

      const assistantMessage =
        notes.length > 0
          ? `${assistantReply}\n\n${t("ai.panel.notes")}\n${notes.map((note) => `- ${note}`).join("\n")}`
          : assistantReply;

      setMessages((prev) => [...prev, { role: "assistant", content: assistantMessage }]);
      if (data.usage) {
        setTokenCount((prev) => prev + data.usage.input_tokens + data.usage.output_tokens);
      }
    } catch (err) {
      const networkError = err instanceof TypeError && /fetch/i.test(err.message);
      let message: string;
      if (networkError) {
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
    } finally {
      setLoading(false);
      setTimeout(() => inputRef.current?.focus(), 100);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      void sendMessage();
    }
  };

  const headingId = useId();
  const contextId = useId();
  const greeting = tables.length > 0 ? tp("ai.panel.greetingTables", tables.length) : t("ai.panel.greeting");

  return (
    <section aria-labelledby={headingId} className="panel flex flex-col" style={{ width: 300, maxHeight: "70vh", minHeight: 340 }}>
      {/* Header */}
      <div className="flex items-center justify-between border-b border-gray-100 px-3 py-2.5">
        <div className="flex items-center gap-2">
          <span aria-hidden="true" className="text-ai-ink">✦</span>
          <h2 id={headingId} className="m-0 text-xs font-semibold text-ink-secondary">{t("ai.panel.title")}</h2>
        </div>
        <button
          type="button"
          onClick={toggleAIPanel}
          aria-label={t("ai.panel.close")}
          className="flex h-6 w-6 items-center justify-center rounded-md text-ink-muted hover:bg-slate-100 hover:text-ink"
        >
          <FiX size={14} />
        </button>
      </div>

      {/* Chat area */}
      <div ref={scrollRef} className="flex-1 overflow-y-auto p-3 space-y-3 min-h-0">
        {/* Greeting */}
        <p className="m-0 text-xs font-medium text-ink-muted">{greeting}</p>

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
                <div className="chat-bubble-user">
                  <span className="sr-only">{t("ai.panel.userSaid")} </span>
                  {msg.content}
                </div>
              ) : (
                <div className="chat-bubble-ai whitespace-pre-wrap">
                  <span className="sr-only">{t("ai.panel.assistantSaid")} </span>
                  {msg.content}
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

      {/* Token count + disclaimer */}
      <div className="px-3 py-1 border-t border-gray-50">
        <p className="m-0 text-[11px] text-ink-muted leading-tight">{t("ai.panel.privacy")}</p>
        {tokenCount > 0 && (
          <p className="m-0 text-[11px] text-ink-muted">{t("ai.panel.tokens", { count: tokenCount })}</p>
        )}
      </div>

      {/* Input */}
      <div className="flex items-center gap-2 px-3 pb-3">
        <input
          ref={inputRef}
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={handleKeyDown}
          aria-label={t("ai.panel.inputLabel")}
          placeholder={t("ai.panel.inputPlaceholder")}
          disabled={loading}
          className="flex-1 rounded-lg border border-border-strong px-3 py-2 text-xs text-ink placeholder:text-ink-subtle focus:border-accent-strong disabled:opacity-50"
        />
        <button
          type="button"
          onClick={() => void sendMessage()}
          disabled={loading || !input.trim()}
          aria-label={t("ai.panel.send")}
          className="flex h-8 w-8 items-center justify-center rounded-lg bg-accent-strong text-white hover:bg-accent-strong-hover disabled:opacity-40 transition-opacity"
        >
          <FiSend size={14} />
        </button>
      </div>
    </section>
  );
}
