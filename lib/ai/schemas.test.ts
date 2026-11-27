import { describe, it, expect } from "vitest";
import { parseResponse } from "./schemas";
const reply = { reply: "Hello", language: "en", emotion: "happy", actions: [] };
describe("AI action parser", () => {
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
});
