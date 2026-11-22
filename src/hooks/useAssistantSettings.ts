import { useCallback, useEffect, useRef, useState } from "react";
import { fetchAISettings, type AISettingsView } from "@/lib/aiSettings";

type Status = "idle" | "loading" | "ready" | "error";

export function useAssistantSettings(enabled: boolean): {
  view: AISettingsView | null;
  status: Status;
  reload: () => void;
  setView: (view: AISettingsView) => void;
} {
  const [view, setViewState] = useState<AISettingsView | null>(null);
  const [tick, setTick] = useState(0);
  const [started, setStarted] = useState(enabled);
  // Outcome of the load for a given tick; anything else means that load is still in flight.
  const [outcome, setOutcome] = useState<{ tick: number; error: boolean } | null>(null);
  const requestId = useRef(0);

  if (enabled && !started) setStarted(true);

  useEffect(() => {
    if (!started) return;
    const id = ++requestId.current;
    const controller = new AbortController();
    fetchAISettings(controller.signal)
      .then((next) => {
        if (id !== requestId.current) return;
        setViewState(next);
        setOutcome({ tick, error: false });
      })
      .catch(() => {
        if (id !== requestId.current || controller.signal.aborted) return;
        setOutcome({ tick, error: true });
      });
    return () => controller.abort();
  }, [started, tick]);

  const reload = useCallback(() => setTick((n) => n + 1), []);
  const setView = useCallback(
    (next: AISettingsView) => {
      requestId.current += 1; // a fresh view from the dialog beats any answer still in flight
      setViewState(next);
      setOutcome({ tick, error: false });
    },
    [tick],
  );

  const status: Status = !started ? "idle" : outcome?.tick === tick ? (outcome.error ? "error" : "ready") : "loading";
  return { view, status, reload, setView };
}
