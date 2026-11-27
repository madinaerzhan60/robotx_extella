import "server-only";
import { isHallucination } from "./hallucinations";
import { guessLanguage } from "./language";

/**
 * Free LLM layer (OpenAI-compatible APIs).
 * 1) Groq   — fast, free tier, no card: https://console.groq.com
 * 2) OpenRouter — fallback when Groq hits its limit: https://openrouter.ai
 * Keys live only on the server (.env.local / Vercel env), never NEXT_PUBLIC.
 */

export type ChatMessage = {
  role: "system" | "user" | "assistant";
  content: string;
};

type Provider = {
  name: string;
  url: string;
  key?: string;
  model: string;
  json: boolean;
  extra?: Record<string, unknown>;
};

function providers(): Provider[] {
  const list: Provider[] = [
    {
      name: "groq",
      url: "https://api.groq.com/openai/v1/chat/completions",
      key: process.env.GROQ_API_KEY,
      model: process.env.GROQ_CHAT_MODEL || "openai/gpt-oss-120b",
      json: true,
      // gpt-oss models think before answering; "low" keeps voice replies fast.
      extra: (process.env.GROQ_CHAT_MODEL || "openai/gpt-oss-120b").includes(
        "gpt-oss",
      )
        ? { reasoning_effort: "low" }
        : {},
    },
    {
      name: "openrouter",
      url: "https://openrouter.ai/api/v1/chat/completions",
      key: process.env.OPENROUTER_API_KEY,
      model: process.env.OPENROUTER_CHAT_MODEL || "openrouter/free",
      json: false,
    },
    {
      // 3) Local model on this laptop (Ollama). No limits, no internet needed.
      name: "ollama",
      url:
        (process.env.OLLAMA_URL || "http://localhost:11434") +
        "/v1/chat/completions",
      key: process.env.OLLAMA_MODEL ? "ollama" : undefined,
      model: process.env.OLLAMA_MODEL || "qwen3:8b",
      json: true,
    },
  ];
  const active = list.filter((p) => p.key);
  // AI_PRIMARY=ollama → ask the laptop model first, cloud only as backup.
  const primary = process.env.AI_PRIMARY;
  return primary
    ? [
        ...active.filter((p) => p.name === primary),
        ...active.filter((p) => p.name !== primary),
      ]
    : active;
}

/** Pulls the first JSON object out of a reply, even if the model wrapped it in text or ```json fences. */
export function extractJson(raw: string): unknown {
  // "thinking" models (qwen3, deepseek-r1…) may put <think>…</think> before the answer
  const text = raw.replace(/<think>[\s\S]*?<\/think>/g, "");
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start === -1 || end <= start) throw Error("No JSON in reply");
  return JSON.parse(text.slice(start, end + 1));
}

export async function chatJson(
  messages: ChatMessage[],
  temperature = 0.6,
): Promise<unknown> {
  const list = providers();
  if (!list.length) throw new Response("AI setup required", { status: 503 });
  let quota = false;
  for (const p of list) {
    try {
      const response = await fetch(p.url, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${p.key}`,
          "Content-Type": "application/json",
          ...(p.name === "openrouter" ? { "X-Title": "Study Buddy" } : {}),
        },
        body: JSON.stringify({
          model: p.model,
          messages,
          temperature,
          max_tokens: 700,
          ...(p.json ? { response_format: { type: "json_object" } } : {}),
          ...p.extra,
        }),
        // a laptop model is slower, especially the first answer after start
        signal: AbortSignal.timeout(p.name === "ollama" ? 60000 : 20000),
      });
      if (!response.ok) {
        if (response.status === 429) quota = true;
        console.error(`${p.name} failed: ${response.status}`);
        continue; // try the next provider
      }
      const data = await response.json();
      const text: string = data.choices?.[0]?.message?.content || "";
      return extractJson(text);
    } catch (error) {
      console.error(
        `${p.name} error: ${error instanceof Error ? error.message : "unknown"}`,
      );
    }
  }
  if (quota) throw new Response("AI quota reached", { status: 429 });
  throw Error("All AI providers failed");
}

const whisperLanguages: Record<string, "kk" | "ru" | "en"> = {
  kazakh: "kk",
  kk: "kk",
  russian: "ru",
  ru: "ru",
  english: "en",
  en: "en",
};

/** Speech-to-text with Groq Whisper (free: ~2000 requests/day). */
export async function transcribe(audio: File, forced?: "kk" | "ru" | "en") {
  if (!process.env.GROQ_API_KEY)
    throw new Response("AI setup required", { status: 503 });
  const form = new FormData();
  const ext = audio.type.includes("wav")
    ? "wav"
    : audio.type.includes("ogg")
      ? "ogg"
      : "webm";
  form.set("file", audio, `speech.${ext}`);
  form.set("model", process.env.GROQ_STT_MODEL || "whisper-large-v3");
  form.set("response_format", "verbose_json");
  form.set("temperature", "0");
  // The user picked the language on the robot's face: don't let Whisper guess.
  if (forced) form.set("language", forced);
  // Context hint for Whisper, in the language we expect (a Kazakh hint pushed Russian speech toward Kazakh).
  const prompts = {
    kk: "Сәлем, Study Buddy! Тапсырманы аяқтадым. Сабақ, оқу, үй жұмысы, дедлайн, таймер.",
    ru: "Привет, Study Buddy! Добавь в туду: сделать лабу. Таймер, дедлайн, экзамен, алгоритмы.",
    auto: "Привет, Study Buddy! Добавь в туду задачу. Таймер на 25 минут.",
  };
  form.set(
    "prompt",
    process.env.STT_PROMPT ||
      prompts[forced === "kk" ? "kk" : forced === "ru" ? "ru" : "auto"],
  );

  const response = await fetch(
    "https://api.groq.com/openai/v1/audio/transcriptions",
    {
      method: "POST",
      headers: { Authorization: `Bearer ${process.env.GROQ_API_KEY}` },
      body: form,
      signal: AbortSignal.timeout(20000),
    },
  );
  if (response.status === 429)
    throw new Response("AI quota reached", { status: 429 });
  if (!response.ok) throw Error(`Whisper failed: ${response.status}`);
  const data = (await response.json()) as {
    text?: string;
    language?: string;
    segments?: { no_speech_prob?: number }[];
  };
  const language =
    whisperLanguages[(data.language || "").toLowerCase()] ?? null;
  let text = (data.text || "").trim().slice(0, 3000);
  // Background noise: Whisper itself says there was probably no speech.
  if (
    data.segments?.length &&
    data.segments.every((s) => (s.no_speech_prob ?? 0) > 0.6)
  )
    text = "";
  if (isHallucination(text)) text = "";
  // Whisper often calls Kazakh "Russian": double-check with the text itself.
  return { text, language: forced ?? guessLanguage(text, language) };
}
