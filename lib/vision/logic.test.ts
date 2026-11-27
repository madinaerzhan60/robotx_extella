import { describe, expect, it } from "vitest";
import {
  PhoneWatch,
  personOffset,
  seesPhone,
  turnDirection,
  type Det,
} from "./logic";

const det = (name: string, score: number, x = 0, w = 100): Det => ({
  categories: [{ categoryName: name, score }],
  boundingBox: { originX: x, originY: 0, width: w, height: 100 },
});

describe("camera logic", () => {
  it("sees a phone only when confident", () => {
    expect(seesPhone([det("cell phone", 0.8)])).toBe(true);
    expect(seesPhone([det("cell phone", 0.2)])).toBe(false);
    expect(seesPhone([det("person", 0.9)])).toBe(false);
  });
  it("finds where the biggest person is", () => {
    expect(personOffset([det("person", 0.9, 0, 100)], 600)).toBeCloseTo(
      -0.833,
      2,
    );
    expect(personOffset([det("person", 0.9, 250, 100)], 600)).toBeCloseTo(0, 5);
    expect(
      personOffset(
        [det("person", 0.9, 0, 50), det("person", 0.9, 400, 200)],
        600,
      ),
    ).toBeCloseTo(0.667, 2);
    expect(personOffset([], 600)).toBeNull();
  });
  it("turns toward the person, not inside the dead zone", () => {
    expect(turnDirection(-0.8)).toBe("spin_left");
    expect(turnDirection(0.8)).toBe("spin_right");
    expect(turnDirection(0.1)).toBeNull();
    expect(turnDirection(null)).toBeNull();
    expect(turnDirection(-0.8, 0.3, true)).toBe("spin_right");
  });
  it("fires after holding a phone, then cools down", () => {
    const w = new PhoneWatch(1500, 45000);
    expect(new PhoneWatch().update(true, 0)).toBe(false); // default hold
    expect(w.update(true, 0)).toBe(false);
    expect(w.update(true, 1000)).toBe(false);
    expect(w.update(true, 1600)).toBe(true);
    expect(w.update(true, 5000)).toBe(false); // cooldown
    expect(w.update(false, 6000)).toBe(false);
    expect(w.update(true, 50000)).toBe(false);
    expect(w.update(true, 51600)).toBe(true);
  });
});
