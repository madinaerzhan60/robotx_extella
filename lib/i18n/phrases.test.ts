import { describe, it, expect } from "vitest";
import {
  fill,
  nextIndex,
  phrases,
  pickLine,
  speakingLanguage,
} from "./phrases";
import en from "./en.json";
import ru from "./ru.json";
import kk from "./kk.json";

const languages = ["kk", "ru", "en"] as const;

describe("robot phrases", () => {
  it("has 4–5 phone lines and praise lines in every language", () => {
    for (const lang of languages) {
      expect(phrases.phoneCaught[lang].length).toBeGreaterThanOrEqual(4);
      expect(phrases.phoneCaught[lang].length).toBeLessThanOrEqual(5);
      expect(phrases.pomodoroDone[lang].length).toBeGreaterThanOrEqual(4);
    }
  });

  it("keeps Kazakh lines in Cyrillic and every praise line mentions the minutes", () => {
    for (const line of phrases.phoneCaught.kk)
      expect(line.replace("TikTok", "")).not.toMatch(/[a-z]/i);
    for (const lang of languages)
      for (const line of phrases.pomodoroDone[lang])
        expect(line).toContain("{minutes}");
  });

  it("uses the last spoken language, else the settings language", () => {
    expect(speakingLanguage("kk", "ru")).toBe("kk");
    expect(speakingLanguage(null, "en")).toBe("en");
    expect(speakingLanguage(undefined, "ru")).toBe("ru");
  });

  it("never picks the same variant twice in a row", () => {
    for (let previous = -1; previous < 5; previous++)
      for (const r of [0, 0.2, 0.5, 0.79, 0.99]) {
        const i = nextIndex(5, previous, () => r);
        expect(i).not.toBe(previous);
        expect(i).toBeGreaterThanOrEqual(0);
        expect(i).toBeLessThan(5);
      }
    expect(nextIndex(1, 0)).toBe(0);
  });

  it("picks lines in the requested language and fills placeholders", () => {
    const line = pickLine("pomodoroDone", "ru", { minutes: 25 });
    expect(
      phrases.pomodoroDone.ru.map((l) => fill(l, { minutes: 25 })),
    ).toContain(line);
    expect(line).toContain("25");
    let previous = "";
    for (let i = 0; i < 20; i++) {
      const next = pickLine("phoneCaught", "kk");
      expect(phrases.phoneCaught.kk).toContain(next);
      expect(next).not.toBe(previous);
      previous = next;
    }
  });

  it("leaves unknown placeholders alone", () => {
    expect(fill("{a} {b}", { a: 1 })).toBe("1 {b}");
  });

  it("dictionaries have the same keys in kk, ru and en", () => {
    expect(Object.keys(kk).sort()).toEqual(Object.keys(en).sort());
    expect(Object.keys(ru).sort()).toEqual(Object.keys(en).sort());
  });
});
