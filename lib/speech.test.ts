import { describe, expect, it } from "vitest";
import { cleanForSpeech, kazakhForRussianVoice } from "./speech";

describe("cleanForSpeech", () => {
  it("removes emojis, markdown and dashes", () => {
    expect(cleanForSpeech("Жарайсың! 🎉🔥 **Молодец** — отдыхай 😊")).toBe(
      "Жарайсың! Молодец, отдыхай",
    );
    expect(cleanForSpeech("- графы\n- деревья")).toBe("графы. деревья");
    expect(cleanForSpeech("Таймер на 25-30 минут")).toBe(
      "Таймер на 25 30 минут",
    );
  });
});
describe("kazakhForRussianVoice", () => {
  it("replaces Kazakh-only letters", () => {
    expect(kazakhForRussianVoice("Сәлем, қалың қалай?")).toBe(
      "Салем, калын калай?",
    );
  });
});
