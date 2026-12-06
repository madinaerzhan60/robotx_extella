/**
 * Pure helpers for the robot's assistant features (no browser APIs, easy to test):
 * morning plan, focus statistics and the voice quiz.
 */
import type { Language } from "@/lib/i18n";
import { fill, phrases } from "@/lib/i18n/phrases";

export const TIMEZONE = "Asia/Almaty";
const DAY = 86_400_000;

/** Calendar date in Almaty, e.g. "2026-12-06". */
export function almatyDay(at: Date | number = Date.now()) {
  return new Date(at).toLocaleDateString("en-CA", { timeZone: TIMEZONE });
}

function almatyTime(at: number) {
  return new Date(at).toLocaleTimeString("en-GB", {
    timeZone: TIMEZONE,
    hour: "2-digit",
    minute: "2-digit",
  });
}

/* ---------------- morning plan ---------------- */

/** True on the first launch of a new (Almaty) day. */
export function needsBrief(lastBriefDay: string | null, now = Date.now()) {
  return lastBriefDay !== almatyDay(now);
}

type BriefTask = {
  title: string;
  status: string;
  due_at: string | null;
  remind_at: string | null;
};

function list(items: string[], language: Language, max = 3) {
  const shown = items.slice(0, max);
  if (items.length > max)
    shown.push(
      fill(phrases.brief[language].more, { count: items.length - max }),
    );
  return shown.join(", ");
}

/**
 * What the robot says on the first launch of the day: tasks for today and
 * deadlines in the next 24 hours (built locally, no AI call needed).
 */
export function dailyBrief(
  tasks: BriefTask[],
  language: Language,
  name = "",
  now = Date.now(),
) {
  const t = phrases.brief[language];
  const today = almatyDay(now);
  const open = tasks.filter((task) => task.status === "todo");
  const time = (value: string | null) => {
    const ms = value ? Date.parse(value) : NaN;
    return Number.isNaN(ms) ? null : ms;
  };
  const withTime = (title: string, at: number) =>
    `${title} ${fill(t.at, { time: almatyTime(at) })}`;

  const soon: { title: string; at: number }[] = [];
  const todays: { title: string; at: number }[] = [];
  let overdue = 0;
  for (const task of open) {
    const due = time(task.due_at);
    const remind = time(task.remind_at);
    if (due !== null && due < now) overdue++;
    else if (due !== null && due - now <= DAY)
      soon.push({ title: task.title, at: due });
    else if (
      [due, remind].some(
        (at) => at !== null && at >= now && almatyDay(at) === today,
      )
    )
      todays.push({
        title: task.title,
        at: Math.min(...[due, remind].filter((a): a is number => a !== null)),
      });
  }
  soon.sort((a, b) => a.at - b.at);
  todays.sort((a, b) => a.at - b.at);

  const parts = [
    fill(t.hello, { name: name.trim() ? `, ${name.trim()}` : "" }),
  ];
  if (todays.length)
    parts.push(
      fill(t.today, {
        list: list(
          todays.map((x) => withTime(x.title, x.at)),
          language,
        ),
      }),
    );
  if (soon.length)
    parts.push(
      fill(t.soon, {
        list: list(
          soon.map((x) => withTime(x.title, x.at)),
          language,
        ),
      }),
    );
  if (overdue) parts.push(fill(t.overdue, { count: overdue }));
  parts.push(todays.length || soon.length || overdue ? t.end : t.nothing);
  return parts.join(" ");
}

/* ---------------- focus statistics ---------------- */

type Session = {
  started_at: string;
  ended_at: string | null;
  duration_minutes: number;
  type: string;
  completed: boolean;
};

/** Minutes of focus a work session really gave (stopped early = time spent). */
export function focusMinutes(session: Session) {
  if (session.type !== "work") return 0;
  if (session.completed) return session.duration_minutes;
  const start = Date.parse(session.started_at);
  const end = session.ended_at ? Date.parse(session.ended_at) : NaN;
  if (Number.isNaN(start) || Number.isNaN(end) || end <= start) return 0;
  return Math.min(session.duration_minutes, Math.floor((end - start) / 60000));
}

/** Focus minutes today and over the last 7 days (Almaty calendar days), plus a per-day list. */
export function focusStats(sessions: Session[], now = Date.now()) {
  const days = Array.from({ length: 7 }, (_, i) =>
    almatyDay(now - (6 - i) * DAY),
  );
  const perDay = Object.fromEntries(days.map((d) => [d, 0])) as Record<
    string,
    number
  >;
  let todaySessions = 0;
  for (const session of sessions) {
    const minutes = focusMinutes(session);
    const day = almatyDay(Date.parse(session.started_at));
    if (!minutes || !(day in perDay)) continue;
    perDay[day] += minutes;
    if (day === days[6] && session.completed) todaySessions++;
  }
  return {
    today: perDay[days[6]],
    week: days.reduce((sum, d) => sum + perDay[d], 0),
    todaySessions,
    days: days.map((day) => ({ day, minutes: perDay[day] })),
  };
}

/* ---------------- voice quiz ---------------- */

export type Quiz = {
  topic: string;
  questions: { question: string; answer: string }[];
  /** Index of the question being asked now. */
  current: number;
  correct: number;
};

export function startQuiz(topic: string, questions: Quiz["questions"]): Quiz {
  return { topic, questions, current: 0, correct: 0 };
}

/** What the phone sends to /api/chat while a question is open. */
export function openQuestion(quiz: Quiz) {
  const q = quiz.questions[quiz.current];
  return {
    topic: quiz.topic,
    number: quiz.current + 1,
    question: q.question,
    answer: q.answer,
  };
}

/** Records a verdict and moves to the next question. */
export function answerQuiz(quiz: Quiz, correct: boolean): Quiz {
  return {
    ...quiz,
    current: quiz.current + 1,
    correct: quiz.correct + (correct ? 1 : 0),
  };
}

export const quizFinished = (quiz: Quiz) =>
  quiz.current >= quiz.questions.length;

export function questionLine(quiz: Quiz, language: Language) {
  return fill(phrases.quiz[language].question, {
    number: quiz.current + 1,
    question: quiz.questions[quiz.current].question,
  });
}

export function scoreLine(correct: number, total: number, language: Language) {
  const t = phrases.quiz[language];
  return fill(correct === total ? t.perfect : t.score, { correct, total });
}
