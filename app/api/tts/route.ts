import { z } from "zod";
import { authorized, body, failure, isDemo, sameOrigin } from "@/lib/api";

/**
 * Natural cloud voices, first one that is configured wins:
 *  1) ElevenLabs — ELEVENLABS_API_KEY (free: 10k credits/month, no card, has Kazakh)
 *  2) Azure Speech — AZURE_SPEECH_KEY + AZURE_SPEECH_REGION
 * With neither, this returns 503 and the phone's built-in voice is used instead.
 */

async function elevenLabs(text: string, language: "kk" | "ru" | "en") {
  const key = process.env.ELEVENLABS_API_KEY;
  if (!key) return null;
  const voice = process.env.ELEVENLABS_VOICE_ID || "cgSgspJ2msm6clMCkdW9"; // "Jessica", playful
  // Flash v2.5 is cheaper and faster but has no Kazakh; v4 Turbo / v3 speak Kazakh.
  const models =
    language === "kk"
      ? [process.env.ELEVENLABS_MODEL_KK || "eleven_v4_turbo", "eleven_v3"]
      : [process.env.ELEVENLABS_MODEL || "eleven_flash_v2_5"];
  for (const model of models) {
    try {
      const response = await fetch(
        `https://api.elevenlabs.io/v1/text-to-speech/${voice}?output_format=mp3_44100_64`,
        {
          method: "POST",
          headers: { "xi-api-key": key, "Content-Type": "application/json" },
          // language_code forces the right pronunciation (otherwise Kazakh may be read as Russian)
          body: JSON.stringify({
            text,
            model_id: model,
            language_code: language,
          }),
          signal: AbortSignal.timeout(20000),
        },
      );
      if (response.ok) return response.arrayBuffer();
      console.error(`ElevenLabs ${model} failed: ${response.status}`);
    } catch (error) {
      console.error(
        `ElevenLabs ${model} error: ${error instanceof Error ? error.message : "unknown"}`,
      );
    }
  }
  return null; // quota used up or bad key → try the next voice
}
const voices = {
  kk: process.env.AZURE_VOICE_KK || "kk-KZ-AigulNeural",
  ru: process.env.AZURE_VOICE_RU || "ru-RU-SvetlanaNeural",
  en: process.env.AZURE_VOICE_EN || "en-US-AnaNeural",
};
const locales = { kk: "kk-KZ", ru: "ru-RU", en: "en-US" };

function escapeXml(text: string) {
  return text.replace(
    /[<>&'"]/g,
    (c) =>
      ({
        "<": "&lt;",
        ">": "&gt;",
        "&": "&amp;",
        "'": "&apos;",
        '"': "&quot;",
      })[c]!,
  );
}

export async function POST(request: Request) {
  try {
    if (isDemo()) sameOrigin(request);
    else await authorized(request);
    const key = process.env.AZURE_SPEECH_KEY;
    const region = process.env.AZURE_SPEECH_REGION;
    if (!process.env.ELEVENLABS_API_KEY && (!key || !region))
      return new Response("Cloud voice not configured", { status: 503 });
    const input = z
      .object({
        text: z.string().min(1).max(600),
        language: z.enum(["kk", "ru", "en"]),
      })
      .safeParse(await body(request));
    if (!input.success) throw new Response("Invalid input", { status: 400 });
    const { text, language } = input.data;
    const eleven = await elevenLabs(text, language);
    if (eleven)
      return new Response(eleven, {
        headers: { "Content-Type": "audio/mpeg", "Cache-Control": "no-store" },
      });
    if (!key || !region)
      return new Response("Cloud voice unavailable", { status: 502 });
    const ssml = `<speak version="1.0" xml:lang="${locales[language]}"><voice name="${voices[language]}"><prosody rate="+5%" pitch="+8%">${escapeXml(text)}</prosody></voice></speak>`;
    const response = await fetch(
      `https://${region}.tts.speech.microsoft.com/cognitiveservices/v1`,
      {
        method: "POST",
        headers: {
          "Ocp-Apim-Subscription-Key": key,
          "Content-Type": "application/ssml+xml",
          "X-Microsoft-OutputFormat": "audio-24khz-48kbitrate-mono-mp3",
          "User-Agent": "study-buddy",
        },
        body: ssml,
        signal: AbortSignal.timeout(15000),
      },
    );
    if (response.status === 429)
      throw new Response("Voice quota reached", { status: 429 });
    if (!response.ok) {
      console.error(`Azure TTS failed: ${response.status}`);
      throw new Response("Voice failed", { status: 502 });
    }
    return new Response(await response.arrayBuffer(), {
      headers: { "Content-Type": "audio/mpeg", "Cache-Control": "no-store" },
    });
  } catch (e) {
    return failure(e);
  }
}
