import { describe, expect, it } from "vitest";
import { encodeMove, parseStatus } from "./ble-transport";

describe("BLE protocol", () => {
  it("encodes moves into short text that fits one BLE packet", () => {
    expect(encodeMove({ action: "forward", speed: 30, duration_ms: 750 })).toBe(
      "F,30,750",
    );
    expect(
      encodeMove({ action: "spin_right", speed: 60, duration_ms: 3000 }),
    ).toBe("SR,60,3000");
    expect(encodeMove({ action: "stop", speed: 0, duration_ms: 0 })).toBe("X");
    expect(
      encodeMove({ action: "spin_left", speed: 60, duration_ms: 3000 }).length,
    ).toBeLessThanOrEqual(20);
  });
  it("parses status notifications", () => {
    expect(parseStatus("S:idle:80")).toEqual({ state: "idle", battery: 80 });
    expect(parseStatus("S:forward")).toEqual({
      state: "forward",
      battery: undefined,
    });
    expect(parseStatus("garbage")).toBeNull();
  });
});
