import { describe, expect, it } from "vitest";
import { concat, downsample, encodeWav } from "./wav";

describe("wav", () => {
  it("downsamples 48k to 16k", () => {
    expect(downsample(new Float32Array(4800), 48000).length).toBe(1600);
  });
  it("concatenates chunks in order", () => {
    const out = concat([new Float32Array([1, 2]), new Float32Array([3])]);
    expect(Array.from(out)).toEqual([1, 2, 3]);
  });
  it("writes a valid 16-bit mono WAV header", async () => {
    const blob = encodeWav(new Float32Array(16000));
    expect(blob.type).toBe("audio/wav");
    expect(blob.size).toBe(44 + 32000);
    const view = new DataView(await blob.arrayBuffer());
    expect(
      String.fromCharCode(
        view.getUint8(0),
        view.getUint8(1),
        view.getUint8(2),
        view.getUint8(3),
      ),
    ).toBe("RIFF");
    expect(view.getUint32(24, true)).toBe(16000);
  });
});
