/** Pure decision logic for the camera features (easy to test, no browser APIs). */

export type Box = {
  originX: number;
  originY: number;
  width: number;
  height: number;
};
export type Det = {
  categories: { categoryName: string; score: number }[];
  boundingBox?: Box;
};

export const PHONE = "cell phone";
export const PERSON = "person";

/** Is a phone visible with enough confidence? */
export function seesPhone(dets: Det[], minScore = 0.45) {
  return dets.some((d) =>
    d.categories.some((c) => c.categoryName === PHONE && c.score >= minScore),
  );
}

/**
 * Where is the (largest) person, from -1 (far left of the frame) to 1 (far right)?
 * null when nobody is visible.
 */
export function personOffset(dets: Det[], frameWidth: number, minScore = 0.5) {
  let best: Box | undefined;
  for (const d of dets) {
    const isPerson = d.categories.some(
      (c) => c.categoryName === PERSON && c.score >= minScore,
    );
    if (!isPerson || !d.boundingBox) continue;
    if (
      !best ||
      d.boundingBox.width * d.boundingBox.height > best.width * best.height
    )
      best = d.boundingBox;
  }
  if (!best || frameWidth <= 0) return null;
  const center = best.originX + best.width / 2;
  return Math.max(-1, Math.min(1, (center / frameWidth) * 2 - 1));
}

/**
 * Which way to turn so the face points at the person.
 * The front camera looks the same way as the robot's face, so a person on the
 * left of the frame is on the robot's left. If your phone is mounted so it is
 * the other way round, set invert = true (NEXT_PUBLIC_TURN_INVERT=true).
 */
export function turnDirection(
  offset: number | null,
  deadZone = 0.3,
  invert = false,
) {
  if (offset === null || Math.abs(offset) < deadZone) return null;
  const left = offset < 0 !== invert;
  return left ? ("spin_left" as const) : ("spin_right" as const);
}

/**
 * Fires once when a phone has been seen continuously for `holdMs`,
 * then stays quiet for `cooldownMs` so the robot doesn't nag non-stop.
 */
export class PhoneWatch {
  private since: number | null = null;
  private lastFired = -Infinity;
  constructor(
    private holdMs = 1500,
    private cooldownMs = 15000,
  ) {}
  update(seen: boolean, now: number) {
    if (!seen) {
      this.since = null;
      return false;
    }
    this.since ??= now;
    if (
      now - this.since >= this.holdMs &&
      now - this.lastFired >= this.cooldownMs
    ) {
      this.lastFired = now;
      this.since = null;
      return true;
    }
    return false;
  }
}
