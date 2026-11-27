import { describe, expect, it } from "vitest";
import { guessLanguage } from "./language";

describe("guessLanguage", () => {
  it("Kazakh letters mean Kazakh even if Whisper said Russian", () => {
    expect(guessLanguage("Сәлем, қалың қалай?", "ru")).toBe("kk");
  });
  it("Kazakh words written without special letters", () => {
    expect(guessLanguage("салем калай жаксы", "ru")).toBe("kk");
  });
  it("keeps Russian as Russian (the team's default)", () => {
    expect(
      guessLanguage("Добавь в туду сделать лабу по алгоритмам", "ru"),
    ).toBe("ru");
    expect(guessLanguage("Сходим в бар после пар", "ru")).toBe("ru");
    expect(guessLanguage("ну ладно, а ты кто", "ru")).toBe("ru");
    expect(guessLanguage("мен", "ru")).toBe("ru");
    expect(guessLanguage("рахмет", "ru")).toBe("ru"); // one word is not enough
  });
  it("overrides a wrong Kazakh label on plain Russian", () => {
    expect(guessLanguage("Привет, как дела у тебя", "kk")).toBe("ru");
  });
  it("keeps English", () => {
    expect(guessLanguage("Set a timer for ten minutes", "en")).toBe("en");
  });
});
