"use client";
import { useEffect, useState } from "react";
import { useStore } from "@/lib/store";
import { useI18n } from "@/lib/i18n/provider";
export function ReminderWatcher() {
  const { data } = useStore();
  const { t } = useI18n();
  const [notice, setNotice] = useState("");
  useEffect(() => {
    function check() {
      for (const task of data.tasks) {
        if (
          task.status === "done" ||
          !task.remind_at ||
          Date.parse(task.remind_at) > Date.now()
        )
          continue;
        const key = `reminded:${task.id}:${task.remind_at}`;
        if (localStorage.getItem(key)) continue;
        localStorage.setItem(key, "true");
        setNotice(task.title);
        // The robot face listens for this and says the reminder out loud.
        dispatchEvent(
          new CustomEvent("robot-reminder", { detail: task.title }),
        );
        if ("Notification" in window && Notification.permission === "granted")
          new Notification(task.title);
      }
    }
    check();
    const timer = setInterval(check, 10000);
    return () => clearInterval(timer);
  }, [data.tasks]);
  return notice ? (
    <div className="toast" role="status">
      {t.reminder}: {notice}
      <button onClick={() => setNotice("")}>{t.dismiss}</button>
    </div>
  ) : null;
}
