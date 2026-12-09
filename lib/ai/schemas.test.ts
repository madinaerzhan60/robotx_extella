import { describe, it, expect } from "vitest";
import { parseResponse } from "./schemas";
const reply = { reply: "Hello", language: "en", emotion: "happy", actions: [] };
describe("AI action parser", () => {
  it("accepts Almaty dates with a +05:00 offset", () => {
    const parsed = parseResponse({
      ...reply,
      actions: [
        { type: "create_task", title: "Exam", due_at: "2026-12-11T09:00:00+05:00", priority: "high" },
        { type: "create_reminder", title: "Call", remind_at: "2026-12-10T09:00:00+05:00" },
      ],
    });
    expect(parsed.invalidActions).toBe(false);
    expect(parsed.actions).toHaveLength(2);
  });
  it("keeps spoken text while discarding all invalid actions", () => {
    expect(
      parseResponse({
        ...reply,
        actions: [
          {
            type: "move",
            command: { action: "forward", speed: 100, duration_ms: 1 },
          },
        ],
      }),
    ).toMatchObject({ reply: "Hello", actions: [], invalidActions: true });
  });
  it("requires reminder date and movement fields", () => {
    for (const action of [
      { type: "create_reminder", title: "Exam" },
      { type: "move", command: { action: "stop" } },
    ])
      expect(parseResponse({ ...reply, actions: [action] }).actions).toEqual(
        [],
      );
  });
  it("rejects unsupported language and missing reply", () => {
    expect(() => parseResponse({ ...reply, language: "xx" })).toThrow();
    expect(() => parseResponse({ actions: [] })).toThrow();
  });
  it("accepts valid actions and rejects overlong lists", () => {
    const action = { type: "save_memory", content: "Studies robotics" };
    expect(parseResponse({ ...reply, actions: [action] }).actions).toHaveLength(
      1,
    );
    expect(
      parseResponse({ ...reply, actions: Array(4).fill(action) }).actions,
    ).toEqual([]);
  });
  it("validates explain_topic, quiz and quiz_check actions", () => {
    const quiz = {
      type: "quiz",
      topic: "Physics",
      questions: [
        { question: "Unit of force?", answer: "Newton" },
        { question: "Speed of light?", answer: "300000 km/s" },
        { question: "Symbol of mass?", answer: "m" },
      ],
    };
    const good = [
      {
        type: "explain_topic",
        topic: "Photosynthesis",
        explanation: "Plants make food from light.",
      },
      quiz,
      { type: "quiz_check", correct: false },
    ];
    expect(parseResponse({ ...reply, actions: good }).actions).toEqual(good);
    for (const bad of [
      { ...quiz, questions: quiz.questions.slice(0, 2) },
      { type: "explain_topic", topic: "X", explanation: "" },
      { type: "explain_topic", topic: "X", explanation: "a".repeat(1201) },
      { type: "quiz_check", correct: "yes" },
    ])
      expect(parseResponse({ ...reply, actions: [bad] })).toMatchObject({
        actions: [],
        invalidActions: true,
      });
  });
});
