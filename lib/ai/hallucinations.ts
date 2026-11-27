/** Phrases Whisper invents on silence/noise (from subtitles in its training data). */
const hallucinations = [
  /продолжение следует/i,
  /субтитр/i,
  /спасибо за (просмотр|внимание)/i,
  /подпис(ывайтесь|ывайся) на канал/i,
  /редактор/i,
  /thank(s)? (you )?for watching/i,
  /^(you|bye\.?|thank you\.?)$/i,
  /amara\.org/i,
  /dimatorzok/i,
];
export function isHallucination(text: string) {
  const clean = text.trim();
  if (clean.replace(/[\s.,!?…-]/g, "").length < 2) return true;
  return hallucinations.some((pattern) => pattern.test(clean));
}
