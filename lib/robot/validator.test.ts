import { describe, it, expect } from "vitest";
import { MovementValidator } from "./validator";
const command = { action: "forward", speed: 60, duration_ms: 3000 };
describe("movement safety", () => {
  it("rejects malformed and excessive commands", () => {
    const v = new MovementValidator();
    for (const input of [
      { ...command, speed: 61 },
      { ...command, duration_ms: 3001 },
      { ...command, action: "fly" },
      null,
    ])
      expect(v.validate(input, false).ok).toBe(false);
  });
  it("locks motion but permits stopping", () => {
    const v = new MovementValidator();
    expect(v.validate(command, true).ok).toBe(false);
    expect(v.validate({ ...command, action: "stop" }, true).ok).toBe(true);
  });
  it("clamps configured limits", () => {
    expect(
      new MovementValidator().validate(command, false, {
        speed: 20,
        duration: 500,
      }),
    ).toMatchObject({ ok: true, command: { speed: 20, duration_ms: 500 } });
  });
  it("rejects bursts and recovers after a second", () => {
    const v = new MovementValidator();
    expect(v.validate(command, false, undefined, 0).ok).toBe(true);
    expect(v.validate(command, false, undefined, 10).ok).toBe(true);
    expect(v.validate(command, false, undefined, 20).ok).toBe(false);
    expect(v.validate(command, false, undefined, 1010).ok).toBe(true);
  });
});
