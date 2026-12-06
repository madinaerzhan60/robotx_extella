/* eslint-disable react-hooks/set-state-in-effect -- Hydrate and subscribe to the external browser store after SSR. */
"use client";
import {
  createContext,
  useContext,
  useEffect,
  useCallback,
  useState,
} from "react";
import type {
  TasksRow,
  MemoriesRow,
  ProfilesRow,
  ConversationsRow,
  MessagesRow,
  PomodoroSessionsRow,
} from "@/types/database";
import { isConfigured } from "@/lib/supabase/client";
export type Snapshot = {
  tasks: TasksRow[];
  memories: MemoriesRow[];
  profiles: ProfilesRow[];
  conversations: ConversationsRow[];
  messages: MessagesRow[];
  pomodoro_sessions: PomodoroSessionsRow[];
};
export const defaultProfile: ProfilesRow = {
  id: "local",
  display_name: "",
  robot_name: "Robo",
  language: "en",
  voice_enabled: true,
  text_size: "normal",
  high_contrast: false,
  reduced_motion: false,
  created_at: "",
};
const empty: Snapshot = {
  tasks: [],
  memories: [],
  profiles: [defaultProfile],
  conversations: [],
  messages: [],
  pomodoro_sessions: [],
};
type Store = {
  data: Snapshot;
  loading: boolean;
  error: string;
  reload: () => Promise<void>;
  save: (
    table: string,
    data: object,
    id?: string,
  ) => Promise<Record<string, unknown>>;
  remove: (table: string, id: string) => Promise<void>;
};
const Context = createContext<Store | null>(null);
export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [data, setData] = useState<Snapshot>(empty);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const reload = useCallback(async () => {
    try {
      setError("");
      if (isConfigured()) {
        const response = await fetch("/api/data");
        if (!response.ok) throw Error("requestFailed");
        setData(await response.json());
      } else {
        const raw = localStorage.getItem("aiqomek-preview");
        if (raw) setData(JSON.parse(raw));
      }
    } catch {
      setError("requestFailed");
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    void reload();
  }, [reload]);
  async function save(table: string, value: object, id?: string) {
    let row: Record<string, unknown>;
    if (isConfigured()) {
      const response = await fetch("/api/data", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ table, data: value, id }),
      });
      if (!response.ok) throw Error("requestFailed");
      row = await response.json();
      await reload();
    } else {
      row = {
        id: id || crypto.randomUUID(),
        user_id: "local",
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        ...value,
      };
      setData((previous) => {
        const key = table as keyof Snapshot;
        const rows = previous[key] as { id: string }[];
        const next = {
          ...previous,
          [key]:
            table === "profiles"
              ? [row]
              : [row, ...rows.filter((r) => r.id !== row.id)],
        };
        if (table === "memories") next.memories = next.memories.slice(0, 50);
        if (table === "messages") next.messages = next.messages.slice(0, 1000);
        localStorage.setItem("aiqomek-preview", JSON.stringify(next));
        return next;
      });
    }
    return row;
  }
  async function remove(table: string, id: string) {
    if (isConfigured()) {
      const response = await fetch("/api/data", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ table, id }),
      });
      if (!response.ok) throw Error("requestFailed");
      await reload();
    } else
      setData((previous) => {
        const key = table as keyof Snapshot;
        const next = {
          ...previous,
          [key]: (previous[key] as { id: string }[]).filter((r) => r.id !== id),
        };
        localStorage.setItem("aiqomek-preview", JSON.stringify(next));
        return next;
      });
  }
  return (
    <Context.Provider value={{ data, loading, error, reload, save, remove }}>
      {children}
    </Context.Provider>
  );
}
export function useStore() {
  const store = useContext(Context);
  if (!store) throw Error("StoreProvider missing");
  return store;
}
