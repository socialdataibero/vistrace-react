"use client";

import { apiFetch } from "@/lib/session";

import React, { useState, useRef, useEffect } from "react";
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
          tables: tables.map((t) => ({
            name: t.name,
            columns: t.columns.map((c) => ({ name: c.name, type: c.type })),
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
          : new Error("No se pudo conectar con el servicio de IA.");
      }

      if (!res.ok) {
        const error = await res.json().catch(() => null) as { message?: unknown } | null;
        throw new Error(typeof error?.message === "string" && error.message.trim()
          ? error.message
          : "No se pudo completar la consulta de IA. Inténtalo de nuevo.");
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
          : normalizedPlan?.summary ?? "Preparé una respuesta, pero quedó vacía.";

      const assistantMessage =
        notes.length > 0
          ? `${assistantReply}\n\nNotas:\n${notes.map((note) => `- ${note}`).join("\n")}`
          : assistantReply;

      setMessages((prev) => [...prev, { role: "assistant", content: assistantMessage }]);
      if (data.usage) {
        setTokenCount((prev) => prev + data.usage.input_tokens + data.usage.output_tokens);
      }
    } catch (err) {
      const networkError =
        err instanceof TypeError && /fetch/i.test(err.message);
      const message = networkError
        ? "No pude conectar con el servicio de IA. La app pudo haberse reiniciado; recarga la página e inténtalo de nuevo."
        : err instanceof Error
          ? err.message
          : "Error desconocido.";

      setMessages((prev) => [
        ...prev,
        { role: "assistant", content: `Error: ${message}` },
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

  const greeting = tables.length > 0
    ? `¿En qué te ayudo a explorar tus datos? Veo ${tables.length} tabla${tables.length !== 1 ? "s" : ""}.`
    : "¿En qué te ayudo a explorar tus datos?";

  return (
    <div className="panel flex flex-col" style={{ width: 300, maxHeight: "70vh", minHeight: 340 }}>
      {/* Header */}
      <div className="flex items-center justify-between border-b border-[var(--line)] px-3">
        <div className="flex items-center gap-2">
          <span style={{ color: "#8b5cf6" }}>✦</span>
          <span className="text-xs font-semibold text-gray-700">Asistente de IA</span>
        </div>
        <button
          onClick={toggleAIPanel}
          aria-label="Cerrar asistente de IA"
          className="h-11 w-11 shrink-0 text-[var(--ink)] hover:bg-[var(--panel)] focus-visible:outline-3 focus-visible:outline-offset-[-3px] focus-visible:outline-[var(--ink)]"
        >
          ✕
        </button>
      </div>

      {/* Chat area */}
      <div ref={scrollRef} className="flex-1 overflow-y-auto p-3 space-y-3 min-h-0">
        {/* Greeting */}
        <div className="text-xs text-gray-500 font-medium">{greeting}</div>

        {/* Context section */}
        {tables.length > 0 && (
          <div className="rounded-lg border border-gray-100 bg-gray-50 text-xs">
            <button
              onClick={() => setContextExpanded((v) => !v)}
              className="flex items-center gap-1.5 w-full px-2.5 py-1.5 text-left text-gray-600 hover:bg-gray-100 rounded-lg"
            >
              <span className="text-[10px]">{contextExpanded ? "▾" : "▸"}</span>
              <span className="font-medium">Contexto</span>
            </button>
            {contextExpanded && (
              <div className="px-2.5 pb-2 space-y-1">
                <div className="text-[10px] text-gray-500">
                  {tables.length} tabla{tables.length !== 1 ? "s" : ""} disponible{tables.length !== 1 ? "s" : ""}
                </div>
                {tables.slice(0, 5).map((t) => (
                  <div key={t.name} className="text-[10px] text-gray-700">
                    <span className="font-medium">{t.name}</span>
                    <span className="text-gray-500"> ({t.columns.length} columnas)</span>
                  </div>
                ))}
                {tables.length > 5 && (
                  <div className="text-[10px] text-gray-500">+{tables.length - 5} más</div>
                )}
                {nodeCount > 0 && (
                  <div className="text-[10px] text-gray-500 mt-1">{nodeCount} nodo{nodeCount !== 1 ? "s" : ""} en el lienzo</div>
                )}
              </div>
            )}
          </div>
        )}

        {/* Messages */}
        {messages.map((msg, i) => (
          <div key={i} className={`flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}>
            {msg.role === "user" ? (
              <div className="chat-bubble-user">{msg.content}</div>
            ) : (
              <div className="chat-bubble-ai whitespace-pre-wrap">{msg.content}</div>
            )}
          </div>
        ))}

        {/* Thinking indicator */}
        {loading && (
          <div className="flex justify-start">
            <div className="thinking-indicator">
              <span style={{ color: "#8b5cf6" }}>✦</span>
              <span className="text-[11px]">Pensando…</span>
              <div className="flex gap-1 ml-1">
                <div className="thinking-dot" />
                <div className="thinking-dot" />
                <div className="thinking-dot" />
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Token count + disclaimer */}
      <div className="px-3 py-1 border-t border-gray-50">
        <p className="text-[9px] text-gray-500 leading-tight">
          Se envían al servicio de IA tus mensajes, los nombres y columnas de tus tablas y un resumen de los nodos. No se envían las filas.
        </p>
        {tokenCount > 0 && (
          <p className="text-[9px] text-gray-500">{tokenCount.toLocaleString()} tokens usados</p>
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
          placeholder="Escribe tu mensaje…"
          aria-label="Mensaje para el asistente de IA"
          disabled={loading}
          className="min-h-11 min-w-0 flex-1 border border-[var(--line)] px-3 py-2 text-xs focus-visible:outline-3 focus-visible:outline-offset-[-3px] focus-visible:outline-[var(--ink)] disabled:opacity-50"
        />
        <button
          onClick={() => void sendMessage()}
          disabled={loading || !input.trim()}
          aria-label="Enviar mensaje"
          className="flex h-11 w-11 shrink-0 items-center justify-center bg-[var(--signal)] text-[var(--ink)] focus-visible:outline-3 focus-visible:outline-offset-[-3px] focus-visible:outline-[var(--ink)] disabled:opacity-40"
          style={{ clipPath: "polygon(0 0, calc(100% - 7px) 0, 100% 7px, 100% 100%, 0 100%)" }}
        >
          <span className="text-sm">➤</span>
        </button>
      </div>
    </div>
  );
}
