import en from "./en.json";
import ru from "./ru.json";
import kk from "./kk.json";
export type Language = "kk" | "ru" | "en";
export const dictionaries = { en, ru, kk };
export function dictionary(language: Language) {
  return dictionaries[language];
}
