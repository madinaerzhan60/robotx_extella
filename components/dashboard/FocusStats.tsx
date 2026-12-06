"use client";
import { Flame } from "lucide-react";
import { useStore } from "@/lib/store";
import { useI18n } from "@/lib/i18n/provider";
import { focusStats } from "@/lib/assistant";

/** Focus minutes today and over the last 7 days, from saved Pomodoro sessions. */
export function FocusStats() {
  const { data } = useStore();
  const { t } = useI18n();
  const stats = focusStats(data.pomodoro_sessions);
  const max = Math.max(1, ...stats.days.map((d) => d.minutes));
  const weekday = (day: string) =>
    new Intl.DateTimeFormat(t.dateLocale, {
      weekday: "short",
      timeZone: "UTC",
    }).format(new Date(`${day}T12:00:00Z`));
  return (
    <section className="panel focus-stats">
      <div className="panel-title">
        <Flame size={20} strokeWidth={1.75} />
        <h2>{t.focusStats}</h2>
      </div>
      <dl className="focus-numbers">
        <div>
          <dt>{t.focusToday}</dt>
          <dd>
            {stats.today} {t.minShort}
          </dd>
        </div>
        <div>
          <dt>{t.focusWeek}</dt>
          <dd>
            {stats.week} {t.minShort}
          </dd>
        </div>
      </dl>
      <p className="helper">
        {stats.todaySessions} {t.sessionsToday}
      </p>
      <ol className="focus-days" aria-label={t.focusWeek}>
        {stats.days.map((d) => (
          <li key={d.day} title={`${d.minutes} ${t.minShort}`}>
            <span
              className="focus-bar"
              style={{ height: `${Math.round((d.minutes / max) * 100)}%` }}
            />
            <small>{weekday(d.day)}</small>
          </li>
        ))}
      </ol>
    </section>
  );
}
