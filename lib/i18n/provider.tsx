"use client";
import { createContext, useContext, useEffect, useState } from "react";
import { useStore } from "@/lib/store";
import { dictionaries, type Language } from "./index";
const Context = createContext({
  language: "en" as Language,
  t: dictionaries.en,
  setLanguage: (_language: Language) => {
    void _language;
  },
});
export function LanguageProvider({ children }: { children: React.ReactNode }) {
  const { data } = useStore();
  const stored = data.profiles[0]?.language;
  const [chosen, setLanguage] = useState<Language | null>(null);
  const language =
    chosen ||
    (["kk", "ru", "en"].includes(stored) ? (stored as Language) : "en");
  useEffect(() => {
    document.documentElement.lang = language;
    const profile = data.profiles[0];
    document.documentElement.dataset.contrast = String(
      !!profile?.high_contrast,
    );
    document.documentElement.dataset.motion = String(!!profile?.reduced_motion);
    document.documentElement.dataset.size = profile?.text_size || "normal";
  }, [language, data.profiles]);
  return (
    <Context.Provider
      value={{ language, t: dictionaries[language], setLanguage }}
    >
      {children}
    </Context.Provider>
  );
}
export const useI18n = () => useContext(Context);
export function LanguageSelect() {
  const { language, t, setLanguage } = useI18n();
  return (
    <label className="language-select">
      <span className="sr-only">{t.language}</span>
      <select
        value={language}
        onChange={(e) => setLanguage(e.target.value as Language)}
      >
        <option value="kk">Қазақша</option>
        <option value="ru">Русский</option>
        <option value="en">English</option>
      </select>
    </label>
  );
}
