import { describe, it, expect } from "vitest";
import {
  almatyDay,
  answerQuiz,
  dailyBrief,
  focusMinutes,
  focusStats,
  needsBrief,
  openQuestion,
  questionLine,
  quizFinished,
  scoreLine,
  startQuiz,
} from "./assistant";

// Sunday 6 Dec 2026, 09:00 in Almaty (UTC+5).
const NOW = Date.parse("2026-12-06T09:00:00+05:00");
const task = (
  title: string,
  due: string | null,
  remind: string | null = null,
  status = "todo",
) => ({
  title,
  status,
  due_at: due,
  remind_at: remind,
});

describe("morning plan", () => {
  it("is due once per Almaty day", () => {
    expect(almatyDay(NOW)).toBe("2026-12-06");
    // 23:30 UTC on the 5th is already the 6th in Almaty.
    expect(almatyDay(Date.parse("2026-12-05T23:30:00Z"))).toBe("2026-12-06");
    expect(needsBrief(null, NOW)).toBe(true);
    expect(needsBrief("2026-12-05", NOW)).toBe(true);
    expect(needsBrief("2026-12-06", NOW)).toBe(false);
  });

  it("lists today's tasks, deadlines within 24 hours and overdue count", () => {
    const text = dailyBrief(
      [
        task("Физика", "2026-12-06T18:00:00+05:00"),
        task("Эссе", "2026-12-07T08:00:00+05:00"),
        task("Позвонить маме", null, "2026-12-06T20:00:00+05:00"),
        task("Курсовая", "2026-12-20T10:00:00+05:00"),
        task("Старое", "2026-12-01T10:00:00+05:00"),
        task("Готово", "2026-12-06T12:00:00+05:00", null, "done"),
      ],
      "ru",
      "Айгерим",
      NOW,
    );
    expect(text).toContain("Привет, Айгерим!");
    expect(text).toContain("На сегодня: Позвонить маме в 20:00.");
    expect(text).toContain(
      "Дедлайны в ближайшие сутки: Физика в 18:00, Эссе в 08:00.",
    );
    expect(text).toContain("Просроченных задач: 1.");
    expect(text).not.toContain("Курсовая");
    expect(text).not.toContain("Готово");
  });

  it("says there is nothing planned, in the chosen language", () => {
    expect(dailyBrief([], "kk", "", NOW)).toBe(
      "Сәлем! Бүгінге тапсырма жоқ. Бірдеңе жоспарлайық па?",
    );
    expect(dailyBrief([], "en", "", NOW)).toContain("No tasks for today");
  });

  it("shortens long lists", () => {
    const many = Array.from({ length: 5 }, (_, i) =>
      task(`T${i}`, `2026-12-06T1${i}:00:00+05:00`),
    );
    expect(dailyBrief(many, "en", "", NOW)).toContain("and 2 more");
  });
});

describe("focus statistics", () => {
  const session = (
    start: string,
    minutes: number,
    completed = true,
    type = "work",
    end?: string,
  ) => ({
    started_at: start,
    ended_at: end ?? start,
    duration_minutes: minutes,
    type,
    completed,
  });

  it("counts a stopped session by the time actually spent", () => {
    expect(
      focusMinutes(
        session(
          "2026-12-06T08:00:00+05:00",
          25,
          false,
          "work",
          "2026-12-06T08:10:30+05:00",
        ),
      ),
    ).toBe(10);
    expect(
      focusMinutes(session("2026-12-06T08:00:00+05:00", 25, true, "break")),
    ).toBe(0);
  });

  it("sums today and the last 7 days, ignoring breaks and older sessions", () => {
    const stats = focusStats(
      [
        session("2026-12-06T08:00:00+05:00", 25),
        session("2026-12-06T07:00:00+05:00", 5, true, "break"),
        session("2026-12-04T10:00:00+05:00", 50),
        session("2026-11-30T10:00:00+05:00", 25), // 7th day back: included
        session("2026-11-29T10:00:00+05:00", 25), // 8 days back: excluded
      ],
      NOW,
    );
    expect(stats.today).toBe(25);
    expect(stats.week).toBe(100);
    expect(stats.todaySessions).toBe(1);
    expect(stats.days).toHaveLength(7);
    expect(stats.days[0]).toEqual({ day: "2026-11-30", minutes: 25 });
    expect(stats.days[6]).toEqual({ day: "2026-12-06", minutes: 25 });
  });
});

describe("voice quiz", () => {
  const questions = [
    { question: "Столица Казахстана?", answer: "Астана" },
    { question: "2 + 2?", answer: "4" },
    { question: "H2O это?", answer: "вода" },
  ];

  it("asks three questions in order and keeps the score", () => {
    let quiz = startQuiz("Разное", questions);
    expect(questionLine(quiz, "ru")).toBe("Вопрос 1. Столица Казахстана?");
    expect(openQuestion(quiz)).toEqual({
      topic: "Разное",
      number: 1,
      question: "Столица Казахстана?",
      answer: "Астана",
    });
    quiz = answerQuiz(quiz, true);
    expect(questionLine(quiz, "kk")).toBe("2-сұрақ. 2 + 2?");
    quiz = answerQuiz(quiz, false);
    expect(quizFinished(quiz)).toBe(false);
    quiz = answerQuiz(quiz, true);
    expect(quizFinished(quiz)).toBe(true);
    expect(scoreLine(quiz.correct, 3, "ru")).toBe(
      "Тест окончен! Правильно 2 из 3.",
    );
    expect(scoreLine(3, 3, "en")).toBe("Perfect! All 3 answers are right!");
  });
});
