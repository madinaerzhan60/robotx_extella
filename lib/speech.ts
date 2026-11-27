/**
 * Prepares AI text for the phone's text-to-speech so it does not read
 * emojis, "минус" for dashes, asterisks, bullets, links, etc.
 */
export function cleanForSpeech(text: string) {
  return (
    text
      // emojis & pictographs, variation selectors, zero-width joiners
      .replace(
        /[\p{Extended_Pictographic}\p{Emoji_Presentation}\u{FE0F}\u{200D}\u{20E3}]/gu,
        "",
      )
      // links
      .replace(/https?:\/\/\S+/g, "")
      // markdown: **bold**, _x_, `code`, # headings, > quotes
      .replace(/[*_`#>~|]+/g, "")
      // list bullets at line start: "- ", "• ", "1. "
      .replace(/^\s*(?:[-•–—]|\d+[.)])\s+/gm, "")
      // dashes between words become a pause
      .replace(/\s+[-–—]+\s+/g, ", ")
      .replace(/[–—]/g, ", ")
      // ranges like 5-10 → "5 до 10" is language-specific; a space is safest
      .replace(/(\d)\s*-\s*(\d)/g, "$1 $2")
      // leftover lone symbols the voice would spell out
      .replace(/[\\/{}[\]<>=+^]/g, " ")
      .replace(/\s*\n+\s*/g, ". ")
      .replace(/\s{2,}/g, " ")
      .replace(/\s+([,.!?])/g, "$1")
      .replace(/([,.!?]){2,}/g, "$1")
      .trim()
  );
}

/**
 * Most phones have no Kazakh voice, and a Russian voice skips or mangles
 * Kazakh-only letters. Swap them for the closest Russian sounds.
 */
const kkToRu: Record<string, string> = {
  ә: "а",
  Ә: "А",
  ө: "о",
  Ө: "О",
  ү: "у",
  Ү: "У",
  ұ: "у",
  Ұ: "У",
  қ: "к",
  Қ: "К",
  ғ: "г",
  Ғ: "Г",
  ң: "н",
  Ң: "Н",
  һ: "х",
  Һ: "Х",
  і: "и",
  І: "И",
};
export function kazakhForRussianVoice(text: string) {
  return text.replace(/[әӘөӨүҮұҰқҚғҒңҢһҺіІ]/g, (c) => kkToRu[c] ?? c);
}
