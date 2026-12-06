import type { Language } from "./index";

/**
 * Lines the robot says on its own (not from the AI), in kk / ru / en.
 * Several variants each, so the robot does not sound like a broken record.
 * Plain text only: they are read aloud by a text-to-speech voice.
 */
export const phrases = {
  /** Camera saw a phone in the user's hands. */
  phoneCaught: {
    kk: [
      "Әй, оқымайсың ба? Телефонды қой, алдымен тапсырма.",
      "Тағы телефон ба? Алдымен сабақ, сосын демалыс.",
      "Мен бәрін көріп тұрмын! Телефонды қойып, оқуға орал.",
      "TikTok қашып кетпейді, ал дедлайн кетеді!",
      "Сәл шыда, фокус уақыты әлі бітпеді. Телефонды кейінге қалдыр.",
    ],
    ru: [
      "Эй, а учиться кто будет? Убери телефон, сначала задание.",
      "Опять телефон? Сначала задание, потом отдых!",
      "Я всё вижу! Убери телефон и вернись к учёбе.",
      "TikTok никуда не убежит, а дедлайн убежит!",
      "Потерпи немного, фокус ещё не закончился. Телефон подождёт.",
    ],
    en: [
      "Hey, phone down! Task first, scrolling later.",
      "The phone again? Study first, then a break.",
      "I can see you! Put the phone away and get back to work.",
      "TikTok will still be there. Your deadline will not wait.",
      "Hang in there, focus time is not over yet. The phone can wait.",
    ],
  },
  /** A focus session finished: praise. {minutes} = length of the session. */
  pomodoroDone: {
    kk: [
      "Жарайсың! {minutes} минут фокус. Енді бес минут демал.",
      "Керемет жұмыс! {minutes} минут оқыдың. Аздап демалып ал.",
      "Міне, нағыз чемпион! {minutes} минут дайын. Демалыс уақыты.",
      "Мықтысың! Тағы {minutes} минут фокус жинадық. Бес минут үзіліс.",
    ],
    ru: [
      "Умница! {minutes} минут фокуса. Теперь отдохни пять минут.",
      "Отличная работа! {minutes} минут учёбы позади. Сделай перерыв.",
      "Вот это сила! Ещё {minutes} минут в копилку. Время отдохнуть.",
      "Ты молодец! {minutes} минут без отвлечений. Пять минут перерыва.",
    ],
    en: [
      "Great job! {minutes} minutes of focus. Take a five minute break.",
      "Well done! {minutes} minutes of studying done. Time to rest.",
      "You are on fire! Another {minutes} minutes in the bank. Break time.",
      "Nice work! {minutes} minutes without distractions. Five minute break.",
    ],
  },
  breakDone: {
    kk: [
      "Үзіліс бітті. Жалғастырайық!",
      "Демалдың ба? Енді қайтадан оқуға!",
      "Уақыт болды, келесі раундқа дайынбыз ба?",
    ],
    ru: [
      "Перерыв окончен. Погнали дальше!",
      "Отдохнул? Возвращаемся к делу!",
      "Время вышло, готов к следующему раунду?",
    ],
    en: [
      "Break is over. Let's keep going!",
      "Rested? Back to work!",
      "Time is up, ready for the next round?",
    ],
  },
  /** Morning plan. */
  brief: {
    kk: {
      hello: "Сәлем{name}!",
      today: "Бүгінгі тапсырмалар: {list}.",
      soon: "Жақын тәулікте дедлайн: {list}.",
      overdue: "Мерзімі өтіп кеткен тапсырма бар: {count}.",
      nothing: "Бүгінге тапсырма жоқ. Бірдеңе жоспарлайық па?",
      more: "және тағы {count}",
      at: "сағат {time}",
      end: "Бастаймыз ба?",
    },
    ru: {
      hello: "Привет{name}!",
      today: "На сегодня: {list}.",
      soon: "Дедлайны в ближайшие сутки: {list}.",
      overdue: "Просроченных задач: {count}.",
      nothing: "На сегодня задач нет. Хочешь что-нибудь запланировать?",
      more: "и ещё {count}",
      at: "в {time}",
      end: "Начнём?",
    },
    en: {
      hello: "Hi{name}!",
      today: "Today: {list}.",
      soon: "Deadlines in the next 24 hours: {list}.",
      overdue: "Overdue tasks: {count}.",
      nothing: "No tasks for today. Want to plan something?",
      more: "and {count} more",
      at: "at {time}",
      end: "Shall we start?",
    },
  },
  quiz: {
    kk: {
      question: "{number}-сұрақ. {question}",
      score: "Тест бітті! Дұрыс жауап саны: {correct}, барлығы {total}.",
      perfect: "Тамаша! Барлық {total} сұраққа дұрыс жауап бердің!",
    },
    ru: {
      question: "Вопрос {number}. {question}",
      score: "Тест окончен! Правильно {correct} из {total}.",
      perfect: "Блестяще! Все {total} ответа правильные!",
    },
    en: {
      question: "Question {number}. {question}",
      score: "Quiz over! You got {correct} out of {total}.",
      perfect: "Perfect! All {total} answers are right!",
    },
  },
} as const;

export type LineKind = "phoneCaught" | "pomodoroDone" | "breakDone";

/** Fills {name} style placeholders. */
export function fill(
  template: string,
  values: Record<string, string | number>,
) {
  return template.replace(/\{(\w+)\}/g, (match, key: string) =>
    key in values ? String(values[key]) : match,
  );
}

/**
 * Language for lines the robot says on its own: the language of the user's
 * last message if speech recognition could tell, otherwise the settings language.
 */
export function speakingLanguage(
  lastHeard: Language | null | undefined,
  settings: Language,
): Language {
  return lastHeard || settings;
}

/** Random variant index that is never the same as the previous one. */
export function nextIndex(
  count: number,
  previous: number,
  random = Math.random,
) {
  if (count <= 1) return 0;
  const pick = Math.floor(random() * (count - 1));
  return previous >= 0 && pick >= previous ? pick + 1 : pick;
}

const lastPicked: Partial<Record<string, number>> = {};

/** A line of `kind` in `language`, different from the last one said. */
export function pickLine(
  kind: LineKind,
  language: Language,
  values: Record<string, string | number> = {},
  random = Math.random,
) {
  const lines = phrases[kind][language];
  const key = `${kind}:${language}`;
  const index = nextIndex(lines.length, lastPicked[key] ?? -1, random);
  lastPicked[key] = index;
  return fill(lines[index], values);
}
