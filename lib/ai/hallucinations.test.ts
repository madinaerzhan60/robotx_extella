import { describe, expect, it } from "vitest";
import { isHallucination } from "./hallucinations";

describe("isHallucination", () => {
  it("drops Whisper noise phrases", () => {
    expect(isHallucination("Продолжение следует...")).toBe(true);
    expect(isHallucination("Субтитры сделал DimaTorzok")).toBe(true);
    expect(isHallucination("Thank you for watching!")).toBe(true);
    expect(isHallucination(" . ")).toBe(true);
  });
  it("keeps real requests", () => {
    expect(isHallucination("Добавь в туду сделать лабу")).toBe(false);
    expect(isHallucination("Сәлем, қалың қалай?")).toBe(false);
  });
});
