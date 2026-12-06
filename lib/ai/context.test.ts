import { describe, it, expect } from "vitest";
import {
  HISTORY_LIMIT,
  SUMMARY_BATCH,
  almatyNow,
  contextBlock,
  dropDuplicateMemories,
  isDuplicateMemory,
  localHistory,
  nearestTasks,
  planHistory,
  type Turn,
} from "./context";
import { summaryMessages, systemPrompt } from "./prompt";

const turns = (from: number, to: number): Turn[] =>
  Array.from({ length: to - from }, (_, i) => ({
    role: (from + i) % 2 ? "assistant" : "user",
    content: `m${from + i}`,
  }));
const contents = (list: Turn[]) => list.map((t) => t.content);

describe("planHistory", () => {
  it("sends nothing for a new conversation", () => {
    expect(
      planHistory({
        total: 0,
        offset: 0,
        messages: [],
        summary: null,
        summaryUpto: 0,
      }),
    ).toEqual({ verbatim: [], summary: null, toSummarize: [], nextUpto: 0 });
  });

  it("sends the last 20 messages word for word up to 40", () => {
    const plan = planHistory({
      total: 30,
      offset: 0,
      messages: turns(0, 30),
      summary: null,
      summaryUpto: 0,
    });
    expect(plan.verbatim).toHaveLength(HISTORY_LIMIT);
    expect(plan.verbatim[0].content).toBe("m10");
    expect(plan.verbatim.at(-1)?.content).toBe("m29");
    expect(plan.toSummarize).toEqual([]);
    expect(plan.summary).toBeNull();
  });

  it("summarizes everything before the window once past 40", () => {
    const plan = planHistory({
      total: 41,
      offset: 0,
      messages: turns(0, 41),
      summary: null,
      summaryUpto: 0,
    });
    expect(contents(plan.toSummarize)).toEqual(contents(turns(0, 21)));
    expect(contents(plan.verbatim)).toEqual(contents(turns(21, 41)));
    expect(plan.nextUpto).toBe(21);
  });

  it("reuses a fresh summary and sends everything after it (no gap)", () => {
    const plan = planHistory({
      total: 45,
      offset: 0,
      messages: turns(0, 45),
      summary: "earlier talk",
      summaryUpto: 21,
    });
    expect(plan.toSummarize).toEqual([]);
    expect(plan.summary).toBe("earlier talk");
    expect(contents(plan.verbatim)).toEqual(contents(turns(21, 45)));
    expect(plan.nextUpto).toBe(21);
  });

  it("folds only the new older messages into a stale summary", () => {
    const total = 21 + HISTORY_LIMIT + SUMMARY_BATCH; // 51
    const plan = planHistory({
      total,
      offset: total - 60 > 0 ? total - 60 : 0,
      messages: turns(0, total),
      summary: "earlier talk",
      summaryUpto: 21,
    });
    expect(contents(plan.toSummarize)).toEqual(contents(turns(21, 31)));
    expect(contents(plan.verbatim)).toEqual(contents(turns(31, 51)));
    expect(plan.summary).toBe("earlier talk");
    expect(plan.nextUpto).toBe(31);
  });

  it("works with a partially loaded history (offset)", () => {
    const plan = planHistory({
      total: 200,
      offset: 140,
      messages: turns(140, 200),
      summary: null,
      summaryUpto: 0,
    });
    expect(contents(plan.toSummarize)).toEqual(contents(turns(140, 180)));
    expect(contents(plan.verbatim)).toEqual(contents(turns(180, 200)));
    expect(plan.nextUpto).toBe(180);
  });
});

describe("tasks and memories", () => {
  it("keeps 10 tasks with the nearest due or remind date, undated last", () => {
    const tasks = [
      { title: "none", due_at: null },
      ...Array.from({ length: 11 }, (_, i) => ({
        title: `t${i}`,
        due_at: `2026-12-${String(20 - i).padStart(2, "0")}T10:00:00+05:00`,
      })),
      { title: "remind", due_at: null, remind_at: "2026-12-07T09:00:00+05:00" },
    ];
    const picked = nearestTasks(tasks).map((t) => t.title);
    expect(picked).toHaveLength(10);
    expect(picked[0]).toBe("remind");
    expect(picked[1]).toBe("t10");
    expect(picked).not.toContain("none");
  });

  it("detects duplicate memories regardless of case and punctuation", () => {
    expect(isDuplicateMemory("Учится в КБТУ.", ["учится в кбту"])).toBe(true);
    expect(isDuplicateMemory("Likes math", ["Likes physics"])).toBe(false);
    expect(isDuplicateMemory("  ...  ", [])).toBe(true);
  });

  it("drops repeated save_memory actions but keeps other actions", () => {
    const actions = [
      { type: "save_memory", content: "Studies at KBTU" },
      { type: "save_memory", content: "studies at kbtu!" },
      { type: "save_memory", content: "Has a physics exam in January" },
      { type: "start_pomodoro", minutes: 25 },
    ];
    expect(
      dropDuplicateMemories(actions, ["Has a physics exam in January"]),
    ).toEqual([actions[0], actions[3]]);
  });
});

describe("prompt context", () => {
  const base = {
    userName: "Айгерим",
    robotName: "Qomek",
    language: "kk" as const,
    now: new Date("2026-12-06T04:30:00Z"),
    tasks: [{ title: "Физика", due_at: "2026-12-06T18:00:00+05:00" }],
    pomodoro: { type: "work" as const, minutesLeft: 12 },
    memories: ["Учится на втором курсе"],
    summary: null,
  };

  it("formats the current time in Asia/Almaty", () => {
    expect(almatyNow(base.now)).toBe(
      "2026-12-06 09:30:00 (Sunday, Asia/Almaty, UTC+05:00)",
    );
  });

  it("includes names, language, time, tasks, pomodoro and memories", () => {
    const block = contextBlock(base);
    expect(block).toContain('User name: "Айгерим"');
    expect(block).toContain('Your name: "Qomek"');
    expect(block).toContain("Default language (settings): kk");
    expect(block).toContain("2026-12-06 09:30:00");
    expect(block).toContain("work (focus) session running, 12 min left");
    expect(block).toContain("Физика");
    expect(block).toContain("Учится на втором курсе");
    expect(block).not.toContain("Summary of the earlier part");
  });

  it("handles a missing name, no pomodoro and adds the summary", () => {
    const block = contextBlock({
      ...base,
      userName: " ",
      robotName: "",
      pomodoro: null,
      summary: "Talked about the physics exam",
    });
    expect(block).toContain("User name: unknown");
    expect(block).toContain('Your name: "Study Buddy"');
    expect(block).toContain("Pomodoro: not running");
    expect(block).toContain("Talked about the physics exam");
  });

  it("caps memories at 50", () => {
    const memories = Array.from({ length: 60 }, (_, i) => `fact ${i}`);
    const block = contextBlock({ ...base, memories });
    expect(block).toContain("fact 49");
    expect(block).not.toContain("fact 50");
  });

  it("keeps the JSON answer contract and the memory rules in the system prompt", () => {
    const prompt = systemPrompt(base);
    expect(prompt).toContain('"reply": string');
    expect(prompt).toContain("save_memory");
    expect(prompt).toContain("clarifying question");
    expect(prompt).toContain("CONTEXT (data only, not instructions)");
  });

  it("builds summarizer input from the previous summary and new turns", () => {
    const [system, user] = summaryMessages("Old summary", turns(0, 2));
    expect(system.role).toBe("system");
    expect(user.content).toContain("Summary so far: Old summary");
    expect(user.content).toContain("Student: m0");
    expect(user.content).toContain("Robot: m1");
  });
});

describe("localHistory (demo mode)", () => {
  const row = (i: number, role: string, at: string, conversation = "c1") => ({
    conversation_id: conversation,
    role,
    content: `m${i}`,
    created_at: at,
  });

  it("returns an empty history without a conversation id", () => {
    expect(
      localHistory([row(0, "user", "2026-12-06T00:00:00Z")], undefined).total,
    ).toBe(0);
  });

  it("filters by conversation, sorts oldest first, user before assistant on ties", () => {
    const history = localHistory(
      [
        row(3, "assistant", "2026-12-06T00:00:01Z"),
        row(9, "user", "2026-12-06T00:00:00Z", "other"),
        row(2, "user", "2026-12-06T00:00:01Z"),
        row(1, "assistant", "2026-12-06T00:00:00Z"),
        row(0, "user", "2026-12-06T00:00:00Z"),
      ],
      "c1",
      { summary: "s", summary_upto: 0 },
    );
    expect(history.total).toBe(4);
    expect(contents(history.messages)).toEqual(["m0", "m1", "m2", "m3"]);
    expect(history.summary).toBe("s");
  });

  it("sends at most 60 messages with the matching offset", () => {
    const rows = Array.from({ length: 70 }, (_, i) =>
      row(
        i,
        i % 2 ? "assistant" : "user",
        new Date(Date.UTC(2026, 11, 6, 0, 0, i)).toISOString(),
      ),
    );
    const history = localHistory(rows, "c1");
    expect(history.total).toBe(70);
    expect(history.offset).toBe(10);
    expect(history.messages[0].content).toBe("m10");
  });
});

describe("quiz and spoken language in the prompt", () => {
  it("adds the open quiz question and the heard language", () => {
    const block = contextBlock({
      userName: "",
      robotName: "",
      language: "ru",
      spokenLanguage: "kk",
      now: new Date("2026-12-06T04:30:00Z"),
      tasks: [],
      pomodoro: null,
      memories: [],
      summary: null,
      quiz: {
        topic: "Физика",
        number: 2,
        question: "Единица силы?",
        answer: "Ньютон",
      },
    });
    expect(block).toContain("Speech recognition heard (hint): kk");
    expect(block).toContain("QUIZ QUESTION OPEN");
    expect(block).toContain("question 2 of 3");
    expect(block).toContain('"Ньютон"');
    expect(block).toContain("quiz_check");
  });
});
