import { MoveCommand, type Move } from "./types";
export class MovementValidator {
  private times: number[] = [];
  validate(
    input: unknown,
    locked: boolean,
    limits = { speed: 60, duration: 3000 },
    now = Date.now(),
  ): { ok: true; command: Move } | { ok: false; reason: string } {
    const parsed = MoveCommand.safeParse(input);
    if (!parsed.success) return { ok: false, reason: "invalidCommand" };
    if (locked && parsed.data.action !== "stop")
      return { ok: false, reason: "movementLocked" };
    this.times = this.times.filter((t) => now - t < 1000);
    if (parsed.data.action !== "stop" && this.times.length >= 2)
      return { ok: false, reason: "rateLimited" };
    this.times.push(now);
    return {
      ok: true,
      command: {
        ...parsed.data,
        speed: Math.min(
          parsed.data.speed,
          Math.max(0, Math.min(60, limits.speed)),
        ),
        duration_ms: Math.min(
          parsed.data.duration_ms,
          Math.max(0, Math.min(3000, limits.duration)),
        ),
      },
    };
  }
}
