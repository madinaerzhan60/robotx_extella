/* eslint-disable react-hooks/set-state-in-effect -- Hydrate and subscribe to the external browser store after SSR. */
"use client";
import { useEffect, useState, useCallback } from "react";
import { useStore } from "@/lib/store";
export type TimerState = {
  id: string;
  end: number;
  started: string;
  minutes: number;
  type: "work" | "break";
};
/** The running timer as /api/chat expects it, or null. */
export function currentPomodoro(now = Date.now()) {
  try {
    const value = JSON.parse(
      localStorage.getItem("pomodoro") || "null",
    ) as TimerState | null;
    if (!value || value.end <= now) return null;
    return {
      type: value.type,
      minutesLeft: Math.min(120, Math.ceil((value.end - now) / 60000)),
    };
  } catch {
    return null;
  }
}
export function startPomodoro(minutes = 25, type: "work" | "break" = "work") {
  const state: TimerState = {
    id: crypto.randomUUID(),
    end: Date.now() + minutes * 60000,
    started: new Date().toISOString(),
    minutes,
    type,
  };
  localStorage.setItem("pomodoro", JSON.stringify(state));
  dispatchEvent(new Event("pomodoro"));
}
export function usePomodoro() {
  const { save } = useStore();
  const [state, setState] = useState<TimerState | null>(null);
  const [remaining, setRemaining] = useState(0);
  const sync = useCallback(() => {
    try {
      const value = JSON.parse(
        localStorage.getItem("pomodoro") || "null",
      ) as TimerState | null;
      setState(value);
      setRemaining(
        value ? Math.max(0, Math.ceil((value.end - Date.now()) / 1000)) : 0,
      );
    } catch {
      setState(null);
    }
  }, []);
  useEffect(() => {
    sync();
    const timer = setInterval(sync, 1000);
    addEventListener("storage", sync);
    addEventListener("pomodoro", sync);
    return () => {
      clearInterval(timer);
      removeEventListener("storage", sync);
      removeEventListener("pomodoro", sync);
    };
  }, [sync]);
  useEffect(() => {
    if (!state || remaining > 0) return;
    const current = localStorage.getItem("pomodoro");
    if (!current || JSON.parse(current).id !== state.id) return;
    localStorage.removeItem("pomodoro");
    dispatchEvent(new Event("pomodoro"));
    void save("pomodoro_sessions", {
      started_at: state.started,
      ended_at: new Date().toISOString(),
      duration_minutes: state.minutes,
      type: state.type,
      completed: true,
    }).catch(() =>
      dispatchEvent(
        new CustomEvent("robot-error", { detail: "requestFailed" }),
      ),
    );
  }, [state, remaining, save]);
  async function stop() {
    if (!state) return;
    localStorage.removeItem("pomodoro");
    dispatchEvent(new Event("pomodoro"));
    await save("pomodoro_sessions", {
      started_at: state.started,
      ended_at: new Date().toISOString(),
      duration_minutes: state.minutes,
      type: state.type,
      completed: false,
    });
  }
  return { state, remaining, stop };
}
