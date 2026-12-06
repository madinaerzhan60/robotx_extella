"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Navigation } from "./Navigation";
import { LanguageSelect, useI18n } from "@/lib/i18n/provider";
import { defaultProfile, useStore } from "@/lib/store";
import { FocusStats } from "@/components/dashboard/FocusStats";
import { startPomodoro, usePomodoro } from "@/lib/hooks/usePomodoro";
import { createClient, isConfigured } from "@/lib/supabase/client";
import { VirtualRobot } from "@/components/robot/VirtualRobot";
import { taskSchema, profileSchema, memorySchema } from "@/lib/data-schema";
import type { TasksRow } from "@/types/database";
export function Workspace({
  section,
}: {
  section: "tasks" | "settings" | "memory" | "history" | "pomodoro";
}) {
  const { t } = useI18n();
  const router = useRouter();
  const store = useStore();
  const timer = usePomodoro();
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<TasksRow | null>(null);
  const [search, setSearch] = useState("");
  const [minutes, setMinutes] = useState(25);
  const [breakMinutes, setBreakMinutes] = useState(5);
  const [type, setType] = useState<"work" | "break">("work");
  const [memoryEdit, setMemoryEdit] = useState<string | null>(null);
  const profile = store.data.profiles[0] || defaultProfile;
  async function run(action: () => Promise<unknown>) {
    setBusy(true);
    setMessage("");
    try {
      await action();
      setMessage("saved");
    } catch {
      setMessage("requestFailed");
    } finally {
      setBusy(false);
    }
  }
  function submitTask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    const iso = (key: string) =>
      values.get(key) ? new Date(String(values.get(key))).toISOString() : null;
    void run(async () => {
      const data = taskSchema.parse({
        title: values.get("title"),
        description: String(values.get("description") || "") || null,
        due_at: iso("due_at"),
        remind_at: iso("remind_at"),
        priority: values.get("priority"),
        status: editing?.status || "todo",
      });
      await store.save("tasks", data, editing?.id);
      setEditing(null);
      form.reset();
    });
  }
  function localDate(value: string | null) {
    if (!value) return "";
    const d = new Date(value);
    return new Date(d.getTime() - d.getTimezoneOffset() * 60000)
      .toISOString()
      .slice(0, 16);
  }
  return (
    <div className="workspace">
      <Navigation />
      <main className="main">
        <header className="topbar">
          <h1>{t[section]}</h1>
          <LanguageSelect />
        </header>
        <div className="content">
          <div className="section-links">
            <Link href="/dashboard/history">{t.history}</Link>
            <Link href="/dashboard/memory">{t.memory}</Link>
          </div>
          {!isConfigured() && <p className="demo-notice">{t.localDemo}</p>}
          {store.loading && <p role="status">{t.loading}</p>}
          {store.error && (
            <div role="alert">
              {t.requestFailed}
              <button onClick={() => void store.reload()}>{t.retry}</button>
            </div>
          )}
          <p role="status">{message ? t[message as keyof typeof t] : ""}</p>
          {section === "tasks" && (
            <>
              <form
                className="panel form-grid"
                onSubmit={submitTask}
                key={editing?.id || "new"}
              >
                <h2>{editing ? t.edit : t.addTask}</h2>
                <label>
                  {t.title}
                  <input
                    name="title"
                    required
                    maxLength={200}
                    defaultValue={editing?.title}
                  />
                </label>
                <label>
                  {t.description}
                  <textarea
                    name="description"
                    maxLength={2000}
                    defaultValue={editing?.description || ""}
                  />
                </label>
                <div className="tools-grid">
                  <label>
                    {t.due}
                    <input
                      name="due_at"
                      type="datetime-local"
                      defaultValue={localDate(editing?.due_at || null)}
                    />
                  </label>
                  <label>
                    {t.remindAt}
                    <input
                      name="remind_at"
                      type="datetime-local"
                      defaultValue={localDate(editing?.remind_at || null)}
                    />
                  </label>
                </div>
                <label>
                  {t.priority}
                  <select
                    name="priority"
                    defaultValue={editing?.priority || "medium"}
                  >
                    {(["low", "medium", "high"] as const).map((value) => (
                      <option key={value} value={value}>
                        {t[value]}
                      </option>
                    ))}
                  </select>
                </label>
                <button className="primary" disabled={busy}>
                  {t.save}
                </button>
                {editing && (
                  <button
                    type="button"
                    className="secondary"
                    onClick={() => setEditing(null)}
                  >
                    {t.cancel}
                  </button>
                )}
              </form>
              <div className="record-list">
                {store.data.tasks.length === 0 && <p>{t.noTasks}</p>}
                {store.data.tasks.map((task) => (
                  <article className="panel record" key={task.id}>
                    <label className="check-row">
                      <input
                        type="checkbox"
                        checked={task.status === "done"}
                        disabled={busy}
                        onChange={() =>
                          void run(() =>
                            store.save(
                              "tasks",
                              taskSchema.parse({
                                ...task,
                                status:
                                  task.status === "done" ? "todo" : "done",
                              }),
                              task.id,
                            ),
                          )
                        }
                      />
                      <strong
                        className={task.status === "done" ? "completed" : ""}
                      >
                        {task.title}
                      </strong>
                    </label>
                    {task.description && <p>{task.description}</p>}
                    <small>
                      {t[task.priority as "low" | "medium" | "high"]}
                      {task.due_at &&
                        ` · ${new Date(task.due_at).toLocaleString(t.dateLocale)}`}
                    </small>
                    <div className="actions">
                      <button
                        className="secondary"
                        onClick={() => setEditing(task)}
                      >
                        {t.edit}
                      </button>
                      <button
                        className="secondary"
                        disabled={busy}
                        onClick={() =>
                          void run(() => store.remove("tasks", task.id))
                        }
                      >
                        {t.remove}
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            </>
          )}
          {section === "settings" && (
            <form
              key={profile.language}
              className="panel form-grid"
              onSubmit={(e) => {
                e.preventDefault();
                const values = new FormData(e.currentTarget);
                void run(() =>
                  store.save(
                    "profiles",
                    profileSchema.parse({
                      display_name: values.get("display_name"),
                      robot_name: values.get("robot_name"),
                      language: values.get("language"),
                      text_size: values.get("text_size"),
                      voice_enabled: values.has("voice_enabled"),
                      high_contrast: values.has("high_contrast"),
                      reduced_motion: values.has("reduced_motion"),
                    }),
                  ),
                );
              }}
            >
              <label>
                {t.name}
                <input
                  name="display_name"
                  maxLength={100}
                  defaultValue={profile.display_name}
                />
              </label>
              <label>
                {t.robotNameLabel}
                <input
                  name="robot_name"
                  required
                  maxLength={50}
                  defaultValue={profile.robot_name}
                />
              </label>
              <label>
                {t.language}
                <select name="language" defaultValue={profile.language}>
                  <option value="kk">Қазақша</option>
                  <option value="ru">Русский</option>
                  <option value="en">English</option>
                </select>
              </label>
              <label>
                {t.textSize}
                <select name="text_size" defaultValue={profile.text_size}>
                  <option value="normal">{t.normal}</option>
                  <option value="large">{t.large}</option>
                </select>
              </label>
              {(
                ["voice_enabled", "high_contrast", "reduced_motion"] as const
              ).map((key) => (
                <label className="check-row" key={key}>
                  <input
                    type="checkbox"
                    name={key}
                    defaultChecked={profile[key]}
                  />
                  {t[key]}
                </label>
              ))}
              <button className="primary" disabled={busy}>
                {t.save}
              </button>
              <button
                type="button"
                className="secondary"
                onClick={() =>
                  void run(async () => {
                    if ("Notification" in window)
                      await Notification.requestPermission();
                  })
                }
              >
                {t.enableNotifications}
              </button>
              {isConfigured() && (
                <button
                  type="button"
                  className="secondary"
                  onClick={() =>
                    void run(async () => {
                      await createClient().auth.signOut();
                      router.push("/login");
                      router.refresh();
                    })
                  }
                >
                  {t.signOut}
                </button>
              )}
              <VirtualRobot />
            </form>
          )}
          {section === "memory" && (
            <>
              <form
                className="panel form-grid"
                key={memoryEdit || "new"}
                onSubmit={(e) => {
                  e.preventDefault();
                  const form = e.currentTarget;
                  const values = new FormData(form);
                  void run(async () => {
                    await store.save(
                      "memories",
                      memorySchema.parse({ content: values.get("content") }),
                      memoryEdit || undefined,
                    );
                    setMemoryEdit(null);
                    form.reset();
                  });
                }}
              >
                <label>
                  {t.memory}
                  <textarea
                    name="content"
                    required
                    maxLength={300}
                    defaultValue={
                      store.data.memories.find((m) => m.id === memoryEdit)
                        ?.content || ""
                    }
                  />
                </label>
                <button className="primary" disabled={busy}>
                  {t.save}
                </button>
              </form>
              <div className="record-list">
                {!store.data.memories.length && <p>{t.empty}</p>}
                {store.data.memories.map((memory) => (
                  <article className="panel record" key={memory.id}>
                    <p>{memory.content}</p>
                    <div className="actions">
                      <button
                        className="secondary"
                        onClick={() => setMemoryEdit(memory.id)}
                      >
                        {t.edit}
                      </button>
                      <button
                        className="secondary"
                        onClick={() =>
                          void run(() => store.remove("memories", memory.id))
                        }
                      >
                        {t.remove}
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            </>
          )}
          {section === "history" && (
            <>
              <label>
                {t.search}
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </label>
              {!store.data.conversations.length && <p>{t.empty}</p>}
              {store.data.conversations
                .filter(
                  (c) =>
                    c.title.toLowerCase().includes(search.toLowerCase()) ||
                    store.data.messages.some(
                      (m) =>
                        m.conversation_id === c.id &&
                        m.content.toLowerCase().includes(search.toLowerCase()),
                    ),
                )
                .map((c) => (
                  <details className="panel history-item" key={c.id}>
                    <summary>{c.title}</summary>
                    {store.data.messages
                      .filter((m) => m.conversation_id === c.id)
                      .sort((a, b) => a.created_at.localeCompare(b.created_at))
                      .map((m) => (
                        <p className="message" key={m.id}>
                          <strong>
                            {m.role === "user" ? t.you : t.robotName}
                          </strong>
                          <br />
                          {m.content}
                        </p>
                      ))}
                  </details>
                ))}
            </>
          )}
          {section === "pomodoro" && <FocusStats />}
          {section === "pomodoro" && (
            <section className="panel form-grid">
              <h2>{timer.state ? t[timer.state.type] : t.pomodoro}</h2>
              <div className="timer-value">
                {String(Math.floor(timer.remaining / 60)).padStart(2, "0")}:
                {String(timer.remaining % 60).padStart(2, "0")}
              </div>
              <label>
                {t.workMinutes}
                <input
                  type="number"
                  min={5}
                  max={60}
                  value={minutes}
                  onChange={(e) => setMinutes(Number(e.target.value))}
                />
              </label>
              <label>
                {t.breakMinutes}
                <input
                  type="number"
                  min={1}
                  max={30}
                  value={breakMinutes}
                  onChange={(e) => setBreakMinutes(Number(e.target.value))}
                />
              </label>
              <select
                value={type}
                onChange={(e) => setType(e.target.value as "work" | "break")}
              >
                <option value="work">{t.work}</option>
                <option value="break">{t.break}</option>
              </select>
              <button
                className="primary"
                disabled={
                  !!timer.state ||
                  minutes < 5 ||
                  minutes > 60 ||
                  breakMinutes < 1 ||
                  breakMinutes > 30
                }
                onClick={() =>
                  startPomodoro(type === "work" ? minutes : breakMinutes, type)
                }
              >
                {t.start}
              </button>
              <button
                className="secondary"
                disabled={!timer.state}
                onClick={() => void run(timer.stop)}
              >
                {t.stopTimer}
              </button>
              <h2>{t.sessions}</h2>
              {store.data.pomodoro_sessions.map((session) => (
                <p key={session.id}>
                  {t[session.type as "work" | "break"]} ·{" "}
                  {session.duration_minutes} {t.minutes} ·{" "}
                  {session.completed ? t.completed : t.sessionStopped}
                </p>
              ))}
            </section>
          )}
        </div>
      </main>
    </div>
  );
}
