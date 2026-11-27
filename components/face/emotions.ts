export const emotions = [
  "happy",
  "excited",
  "angry",
  "sleepy",
  "listening",
  "thinking",
  "speaking",
  "focus",
] as const;
export type Emotion = (typeof emotions)[number];
