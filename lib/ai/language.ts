/**
 * Whisper sometimes labels Kazakh speech as Russian. Fix the label using the text itself,
 * but only on STRONG evidence — Russian is the default for this team.
 *  - Kazakh-only letters (ә ғ қ ң ө ұ ү һ і), or
 *  - at least 2 distinctive Kazakh words (none of them look like Russian words).
 */
const KAZAKH_LETTERS = /[әғқңөұүһіӘҒҚҢӨҰҮҺІ]/;
const KAZAKH_WORDS = new Set([
  "сіз",
  "сиз",
  "біз",
  "маған",
  "саған",
  "маган",
  "саган",
  "жоқ",
  "жок",
  "иә",
  "керек",
  "болады",
  "болды",
  "емес",
  "туралы",
  "рахмет",
  "салем",
  "жақсы",
  "жаксы",
  "калай",
  "қалай",
  "кандай",
  "қандай",
  "канша",
  "қанша",
  "неге",
  "кашан",
  "қашан",
  "бугин",
  "ертен",
  "сабак",
  "айтшы",
  "уакыт",
  "тапсырма",
  "жарайсын",
  "оқу",
  "оку",
  "кім",
  "ким",
  "менің",
  "менин",
  "сенің",
  "сенин",
]);

export function guessLanguage(
  text: string,
  whisper: "kk" | "ru" | "en" | null,
): "kk" | "ru" | "en" | null {
  if (KAZAKH_LETTERS.test(text)) return "kk";
  const words = text.toLowerCase().match(/[а-яё]+/g) || [];
  const hits = words.filter((w) => KAZAKH_WORDS.has(w)).length;
  if (hits >= 2) return "kk";
  // Whisper said Kazakh but there is no real sign of Kazakh → it's Russian.
  if (whisper === "kk" && words.length > 0) return "ru";
  return whisper;
}
