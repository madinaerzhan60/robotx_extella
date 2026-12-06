"use client";
import Link from "next/link";
import { FaceModeLink } from "@/components/robot/FaceModeLink";
import { useRobot } from "@/lib/hooks/useRobot";
import { useEffect, useState } from "react";
import { Plus, Timer, ListTodo, Play } from "lucide-react";
import { Navigation } from "@/components/dashboard/Navigation";
import { useStore } from "@/lib/store";
import { usePomodoro, startPomodoro } from "@/lib/hooks/usePomodoro";
import { RobotFace } from "@/components/face/RobotFace";
import { useEmotion } from "@/lib/hooks/useEmotion";
import { createClient, isConfigured } from "@/lib/supabase/client";
import { LanguageSelect, useI18n } from "@/lib/i18n/provider";
import { FocusStats } from "@/components/dashboard/FocusStats";
export default function Dashboard() {
  const { emotion } = useEmotion();
  const store = useStore();
  const robot = useRobot();
  const timer = usePomodoro();
  const { t } = useI18n();
  const [name, setName] = useState("");
  const [date, setDate] = useState("");
  useEffect(() => {
    const update = () =>
      setDate(
        new Intl.DateTimeFormat(t.dateLocale, {
          weekday: "long",
          day: "numeric",
          month: "long",
          timeZone: "Asia/Almaty",
        }).format(new Date()),
      );
    update();
    const timer = setInterval(update, 60000);
    return () => clearInterval(timer);
  }, [t.dateLocale]);
  useEffect(() => {
    if (!isConfigured()) return;
    let active = true;
    void createClient()
      .auth.getUser()
      .then(({ data }) => {
        if (active)
          setName(
            typeof data.user?.user_metadata.display_name === "string"
              ? data.user.user_metadata.display_name
              : "",
          );
      });
    return () => {
      active = false;
    };
  }, []);
  return (
    <div className="workspace">
      <Navigation />
      <main className="main">
        <header className="topbar">
          <h1>{t.today}</h1>
          <LanguageSelect />
        </header>
        <div className="content">
          {!isConfigured() && <p className="demo-notice">{t.localDemo}</p>}
          <div className="today-heading">
            <h2>
              {t.greeting},{" "}
              {store.data.profiles[0]?.display_name || name || t.guest}
            </h2>
            <time>{date}</time>
          </div>
          <section className="device-card">
            <div className="device-screen">
              <RobotFace emotion={emotion} />
            </div>
            <div className="device-details">
              <div className="device-title">
                <h2>{store.data.profiles[0]?.robot_name || t.robotName}</h2>
                <span className="connection">
                  <span className="connection-dot" />
                  {process.env.NEXT_PUBLIC_ROBOT_TRANSPORT === "mqtt"
                    ? robot.connected
                      ? t.connected
                      : t.offline
                    : t.mock}
                </span>
              </div>
              <p>
                {t.emotion}: {t[emotion]}
              </p>
              <FaceModeLink
                className="primary"
                href={`/robot?emotion=${emotion}`}
              >
                {t.openFace}
              </FaceModeLink>
            </div>
          </section>
          <div className="tools-grid">
            <section className="panel">
              <div className="panel-title">
                <ListTodo size={20} strokeWidth={1.75} />
                <h2>{t.tasks}</h2>
              </div>
              <div className="empty-tasks">
                {store.data.tasks
                  .filter(
                    (task) =>
                      task.status === "todo" &&
                      (!task.due_at ||
                        new Date(task.due_at).toLocaleDateString("en-CA", {
                          timeZone: "Asia/Almaty",
                        }) ===
                          new Date().toLocaleDateString("en-CA", {
                            timeZone: "Asia/Almaty",
                          })),
                  )
                  .slice(0, 5)
                  .map((task) => (
                    <p key={task.id}>{task.title}</p>
                  ))}
                {!store.data.tasks.some((task) => task.status === "todo") && (
                  <span>{t.noTasks}</span>
                )}
                <Link className="secondary" href="/dashboard/tasks">
                  <Plus size={20} strokeWidth={1.75} />
                  {t.addTask}
                </Link>
              </div>
            </section>
            <section className="panel">
              <div className="panel-title">
                <Timer size={20} strokeWidth={1.75} />
                <h2>{t.pomodoro}</h2>
              </div>
              <div className="timer-value">
                {timer.state
                  ? `${Math.floor(timer.remaining / 60)}:${String(timer.remaining % 60).padStart(2, "0")}`
                  : t.timer}
              </div>
              <button
                className="secondary"
                disabled={!!timer.state}
                onClick={() => startPomodoro()}
              >
                <Play size={20} strokeWidth={1.75} />
                {t.startTimer}
              </button>
              <Link className="helper" href="/dashboard/pomodoro">
                {t.pomodoro}
              </Link>
            </section>
            <FocusStats />
          </div>
        </div>
      </main>
    </div>
  );
}
