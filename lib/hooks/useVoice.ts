"use client";
import {
  useState,
  useRef,
  useEffect,
  useCallback,
  useSyncExternalStore,
} from "react";
import { useStore } from "@/lib/store";
import { useI18n } from "@/lib/i18n/provider";
import type { Emotion } from "@/components/face/emotions";
import { sendMovement } from "@/lib/robot";
import { startPomodoro } from "./usePomodoro";
import { AiResponse } from "@/lib/ai/schemas";
import { cleanForSpeech, kazakhForRussianVoice } from "@/lib/speech";
import { concat, downsample, encodeWav } from "@/lib/audio/wav";

type Result = {
  type: string;
  status: string;
  action?: {
    type: string;
    minutes?: number;
    command?: unknown;
    title?: string;
    due_at?: string | null;
    remind_at?: string;
    priority?: string;
    content?: string;
  };
};

export type SpeechMode = "auto" | "kk" | "ru";
function readMode(): SpeechMode {
  try {
    const v = localStorage.getItem("speech-lang");
    // Russian by default: the team talks Russian; ҚАЗ / АВТО are one tap away.
    return v === "kk" || v === "auto" ? v : "ru";
  } catch {
    return "ru";
  }
}

function subscribeMode(callback: () => void) {
  addEventListener("speech-lang", callback);
  return () => removeEventListener("speech-lang", callback);
}

/** Minimal typing for Chrome's (webkit)SpeechRecognition. */
type SpeechRecognitionLike = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  start(): void;
  abort(): void;
  onresult:
    | ((event: {
        resultIndex: number;
        results: ArrayLike<
          { isFinal: boolean } & ArrayLike<{ transcript: string }>
        >;
      }) => void)
    | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
};
function getRecognizerClass(): (new () => SpeechRecognitionLike) | undefined {
  if (typeof window === "undefined") return undefined;
  const w = window as unknown as Record<string, unknown>;
  return (w.SpeechRecognition || w.webkitSpeechRecognition) as
    (new () => SpeechRecognitionLike) | undefined;
}

/* ---------- Voice activity detection (hands-free) settings ---------- */
const START_AFTER_MS = 120; // loud this long → user started talking
const PRE_ROLL_MS = 500; // audio kept from before speech was detected
const STOP_AFTER_SILENCE_MS = 1100; // quiet this long → user finished
const MIN_SPEECH_MS = 350; // shorter = cough/click, ignored
const MAX_RECORD_MS = 15000;
const MIN_THRESHOLD = 0.018; // RMS; raised automatically in noisy rooms
const COOLDOWN_AFTER_SPEAK_MS = 600; // don't hear our own voice

async function request(path: string, init: RequestInit) {
  const response = await fetch(path, {
    ...init,
    signal: AbortSignal.timeout(40000),
  });
  if (!response.ok)
    throw Error(
      response.status === 429
        ? "quota"
        : response.status === 401 || response.status === 503
          ? "aiSetup"
          : "networkError",
    );
  return response;
}

let cloudVoice: "unknown" | "yes" | "no" = "unknown";

export function useVoice(emote: (emotion: Emotion) => void) {
  const { data, reload, save } = useStore();
  const { language, t } = useI18n();
  const [state, setState] = useState<"idle" | "recording" | "busy">("idle");
  const [listening, setListening] = useState(false); // hands-free mode on
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [speaking, setSpeaking] = useState(false);
  // Speech language: "auto" = Whisper guesses; "kk"/"ru" = fixed language
  // (Chrome's Google recognizer when available — much better for Kazakh).
  const speechMode = useSyncExternalStore(
    subscribeMode,
    readMode,
    () => "ru" as SpeechMode,
  );
  const speechModeRef = useRef<SpeechMode>(speechMode);
  useEffect(() => {
    speechModeRef.current = speechMode;
  }, [speechMode]);
  const recognizer = useRef<SpeechRecognitionLike | null>(null);
  const googleOff = useRef(false); // Google recognizer failed → use Whisper

  const stream = useRef<MediaStream | null>(null);
  const audioCtx = useRef<AudioContext | null>(null);
  const processor = useRef<ScriptProcessorNode | null>(null);
  const capturing = useRef(false); // currently recording the user
  const player = useRef<HTMLAudioElement | null>(null);
  const blocked = useRef(false); // thinking or speaking → ignore the mic
  const cooldownUntil = useRef(0);
  const conversation = useRef<string | undefined>(undefined);
  // Demo mode (no Supabase): the phone remembers the last turns and sends them along.
  const history = useRef<{ role: "user" | "assistant"; content: string }[]>([]);
  const [heard, setHeard] = useState("");
  const generation = useRef(0);
  const alive = useRef(true);
  const latest = useRef({ data, language, t, save, reload, emote });
  useEffect(() => {
    latest.current = { data, language, t, save, reload, emote };
  });

  /* ---------------- speaking ---------------- */
  function stopSpeaking() {
    player.current?.pause();
    player.current = null;
    if (typeof speechSynthesis !== "undefined") speechSynthesis.cancel();
    setSpeaking(false);
  }

  /** 1) Azure neural voice via /api/tts (if AZURE_SPEECH_KEY is set) 2) phone's built-in voice */
  async function speak(reply: string, lang: string, token: number) {
    if (latest.current.data.profiles[0]?.voice_enabled === false) return;
    const spoken = cleanForSpeech(reply);
    if (!spoken) return;
    blocked.current = true;
    try {
      recognizer.current?.abort(); // don't let the robot hear itself
    } catch {}
    try {
      if (cloudVoice !== "no") {
        try {
          const response = await fetch("/api/tts", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ text: spoken, language: lang }),
            signal: AbortSignal.timeout(25000),
          });
          if (response.status === 503) cloudVoice = "no";
          if (response.ok) {
            cloudVoice = "yes";
            const url = URL.createObjectURL(await response.blob());
            if (token !== generation.current) return;
            const audio = new Audio(url);
            player.current = audio;
            setSpeaking(true);
            await new Promise<void>((resolve) => {
              audio.onended = () => resolve();
              audio.onerror = () => resolve();
              audio.play().catch(() => resolve());
            });
            URL.revokeObjectURL(url);
            return;
          }
        } catch {
          /* fall back to the phone voice */
        }
      }
      await speakWithPhone(spoken, lang, token);
    } finally {
      setSpeaking(false);
      cooldownUntil.current = Date.now() + COOLDOWN_AFTER_SPEAK_MS;
      blocked.current = false;
      resumeGoogle();
    }
  }

  async function speakWithPhone(spoken: string, lang: string, token: number) {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    const wanted = { kk: "kk", ru: "ru", en: "en" }[lang] || "ru";
    let voices = speechSynthesis.getVoices();
    if (!voices.length)
      await new Promise<void>((resolve) => {
        speechSynthesis.addEventListener(
          "voiceschanged",
          () => {
            voices = speechSynthesis.getVoices();
            resolve();
          },
          { once: true },
        );
        setTimeout(resolve, 800);
      });
    const score = (v: SpeechSynthesisVoice) =>
      (/google|natural|neural|wavenet|enhanced/i.test(v.name) ? 2 : 0) +
      (v.localService ? 0 : 1);
    const byLang = (code: string) =>
      voices
        .filter((v) => v.lang.toLowerCase().replace("_", "-").startsWith(code))
        .sort((a, b) => score(b) - score(a))[0];
    const kkVoice = wanted === "kk" ? byLang("kk") : undefined;
    const voice = wanted === "kk" ? kkVoice || byLang("ru") : byLang(wanted);
    if (!voice || token !== generation.current) return;
    const line =
      wanted === "kk" && !kkVoice ? kazakhForRussianVoice(spoken) : spoken;
    setSpeaking(true);
    await new Promise<void>((resolve) => {
      const utterance = new SpeechSynthesisUtterance(line);
      utterance.voice = voice;
      utterance.lang = voice.lang;
      utterance.pitch = 1.1;
      utterance.rate = 1;
      utterance.onend = () => resolve();
      utterance.onerror = () => resolve();
      speechSynthesis.speak(utterance);
    });
  }

  /* ---------------- thinking ---------------- */
  async function processRecording(
    blob: Blob | null,
    token: number,
    given?: { text: string; language: string },
  ) {
    const { language, t, save, reload, emote } = latest.current;
    blocked.current = true;
    setState("busy");
    emote("thinking");
    let mood: Emotion | undefined;
    try {
      let transcript: { text?: string; language?: string | null };
      if (given) transcript = given;
      else {
        const form = new FormData();
        form.set("audio", blob!, "recording.wav");
        if (speechModeRef.current !== "auto")
          form.set("language", speechModeRef.current);
        transcript = await (
          await request("/api/stt", { method: "POST", body: form })
        ).json();
      }
      if (token !== generation.current) return;
      const heardText = transcript.text?.trim();
      if (!heardText) return; // noise, not speech: just keep listening
      setHeard(heardText);
      setError("");
      setConfirmation("");
      const payload = await (
        await request("/api/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            text: heardText,
            language: transcript.language || language,
            conversationId: conversation.current,
            history: history.current.slice(-8),
            localTasks: latest.current.data.tasks
              .filter((task) => task.status === "todo")
              .slice(0, 30)
              .map((task) => ({ title: task.title, due_at: task.due_at })),
          }),
        })
      ).json();
      if (token !== generation.current) return;
      const reply = AiResponse.parse(payload);
      conversation.current = payload.conversationId;
      history.current = [
        ...history.current,
        { role: "user" as const, content: heardText },
        { role: "assistant" as const, content: reply.reply },
      ].slice(-12);
      setText(reply.reply);
      mood = reply.emotion;
      emote(mood);
      // Real AI answer → the robot page can play a matching body move.
      dispatchEvent(new CustomEvent("robot-reply", { detail: mood }));
      const messages = [];
      for (const result of (payload.results || []) as Result[]) {
        if (result.status === "pending" && result.action) {
          try {
            const a = result.action;
            if (a.type === "move") sendMovement(a.command);
            else if (a.type === "start_pomodoro") startPomodoro(a.minutes);
            // Demo mode (no Supabase): save to this phone's local storage.
            else if (a.type === "create_task")
              await save("tasks", {
                title: a.title,
                due_at: a.due_at ?? null,
                remind_at: null,
                priority: a.priority || "medium",
                status: "todo",
                source: "ai",
                description: null,
              });
            else if (a.type === "create_reminder")
              await save("tasks", {
                title: a.title,
                due_at: null,
                remind_at: a.remind_at,
                priority: "medium",
                status: "todo",
                source: "ai",
                description: null,
              });
            else if (a.type === "save_memory")
              await save("memories", { content: a.content, category: null });
            messages.push(t.actionCompleted);
          } catch {
            messages.push(t.actionFailed);
          }
        } else
          messages.push(
            result.status === "completed" ? t.actionCompleted : t.actionFailed,
          );
      }
      if (payload.invalidActions) messages.push(t.actionFailed);
      setConfirmation(messages.join(" · "));
      await reload();
      await speak(reply.reply, reply.language, token);
    } catch (e) {
      if (token !== generation.current) return;
      setError(e instanceof Error ? e.message : "networkError");
    } finally {
      blocked.current = false;
      cooldownUntil.current = Date.now() + COOLDOWN_AFTER_SPEAK_MS;
      resumeGoogle();
      if (alive.current && token === generation.current) {
        setState("idle");
        if (mood && mood !== "happy")
          setTimeout(() => {
            if (alive.current && token === generation.current)
              latest.current.emote("happy");
          }, 5000);
        else emote("happy");
      }
    }
  }

  /* ---------------- listening (VAD) ---------------- */
  function stopListening() {
    const rec = recognizer.current;
    recognizer.current = null;
    if (rec) {
      rec.onend = null;
      rec.onresult = null;
      rec.onerror = null;
      try {
        rec.abort();
      } catch {}
    }
    if (processor.current) processor.current.onaudioprocess = null;
    processor.current?.disconnect();
    processor.current = null;
    capturing.current = false;
    stream.current?.getTracks().forEach((track) => track.stop());
    stream.current = null;
    void audioCtx.current?.close();
    audioCtx.current = null;
    setListening(false);
  }

  /* ---------------- Google recognizer (Chrome) ---------------- */
  function googleAvailable() {
    return (
      speechModeRef.current !== "auto" &&
      !googleOff.current &&
      typeof window !== "undefined" &&
      !!getRecognizerClass()
    );
  }

  /** (Re)start one round of Chrome speech recognition; it detects pauses itself. */
  function resumeGoogle() {
    if (!recognizer.current || !alive.current) return;
    setTimeout(
      () => {
        const rec = recognizer.current;
        if (!rec || blocked.current) return;
        try {
          rec.start();
        } catch {
          /* already running */
        }
      },
      Math.max(150, cooldownUntil.current - Date.now()),
    );
  }

  function startGoogle() {
    const Recognizer = getRecognizerClass()!;
    const rec = new Recognizer();
    rec.lang = speechModeRef.current === "kk" ? "kk-KZ" : "ru-RU";
    rec.continuous = false;
    rec.interimResults = true;
    rec.maxAlternatives = 1;
    recognizer.current = rec;
    rec.onresult = (event) => {
      let finalText = "";
      let interim = "";
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const r = event.results[i];
        if (r.isFinal) finalText += r[0].transcript;
        else interim += r[0].transcript;
      }
      if (interim && !blocked.current) {
        setState("recording");
        setHeard(interim);
        latest.current.emote("listening");
      }
      if (finalText.trim() && !blocked.current) {
        const token = ++generation.current;
        void processRecording(null, token, {
          text: finalText.trim(),
          language: speechModeRef.current,
        });
      }
    };
    rec.onerror = (event) => {
      if (
        event.error === "not-allowed" ||
        event.error === "service-not-allowed"
      ) {
        if (event.error === "not-allowed") setError("micDenied");
      }
      if (
        event.error === "language-not-supported" ||
        event.error === "service-not-allowed" ||
        event.error === "network"
      ) {
        // This phone can't do it → switch to Whisper with the fixed language.
        googleOff.current = true;
        stopListening();
        void startListening().catch(() => {});
      }
    };
    rec.onend = () => {
      if (!blocked.current) {
        setState((s) => (s === "recording" ? "idle" : s));
        resumeGoogle();
      }
    };
    setListening(true);
    rec.start();
  }

  async function startListening() {
    // Microphone & Bluetooth only work on https, localhost, or with the Chrome flag (docs/PHONE.md)
    if (!window.isSecureContext) throw Error("notSecure");
    if (googleAvailable()) {
      startGoogle();
      return;
    }
    if (!navigator.mediaDevices) throw Error("micUnsupported");
    const mic = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
        channelCount: 1,
      },
    });
    stream.current = mic;
    const ctx = new AudioContext();
    audioCtx.current = ctx;
    await ctx.resume();
    const source = ctx.createMediaStreamSource(mic);
    // Raw samples (not MediaRecorder) so we can keep audio from BEFORE speech starts.
    const node = ctx.createScriptProcessor(2048, 1, 1);
    processor.current = node;
    const silent = ctx.createGain();
    silent.gain.value = 0; // the node must be connected to run; keep it silent
    source.connect(node);
    node.connect(silent);
    silent.connect(ctx.destination);

    const rate = ctx.sampleRate;
    const tickMs = (2048 / rate) * 1000; // ~43 ms at 48 kHz
    const preRollChunks = Math.ceil(PRE_ROLL_MS / tickMs);
    let preRoll: Float32Array[] = [];
    let chunks: Float32Array[] = [];
    let noise = 0.01;
    let loudMs = 0;
    let recordedMs = 0;
    let silenceMs = 0;
    let voicedMs = 0;

    const finish = (keep: boolean) => {
      capturing.current = false;
      const audio = chunks;
      chunks = [];
      preRoll = [];
      if (!keep || !alive.current) {
        setState("idle");
        latest.current.emote("happy");
        return;
      }
      const token = ++generation.current;
      const wav = encodeWav(downsample(concat(audio), rate));
      void processRecording(wav, token);
    };

    setListening(true);
    node.onaudioprocess = (event) => {
      const input = new Float32Array(event.inputBuffer.getChannelData(0));
      let sum = 0;
      for (const v of input) sum += v * v;
      const rms = Math.sqrt(sum / input.length);

      if (!capturing.current) {
        preRoll.push(input);
        if (preRoll.length > preRollChunks) preRoll.shift();
        if (blocked.current || Date.now() < cooldownUntil.current) {
          loudMs = 0;
          return;
        }
        const threshold = Math.max(MIN_THRESHOLD, noise * 3);
        if (rms > threshold) {
          loudMs += tickMs;
          if (loudMs >= START_AFTER_MS) {
            // user started talking: keep the pre-roll so the first syllable is not lost
            capturing.current = true;
            chunks = [...preRoll];
            recordedMs = chunks.length * tickMs;
            voicedMs = loudMs;
            silenceMs = 0;
            setState("recording");
            latest.current.emote("listening");
          }
        } else {
          loudMs = 0;
          noise = noise * 0.95 + rms * 0.05; // learn the room noise
        }
        return;
      }

      chunks.push(input);
      recordedMs += tickMs;
      if (rms > Math.max(MIN_THRESHOLD, noise * 2.2)) {
        voicedMs += tickMs;
        silenceMs = 0;
      } else silenceMs += tickMs;
      if (silenceMs > STOP_AFTER_SILENCE_MS) finish(voicedMs >= MIN_SPEECH_MS);
      else if (recordedMs > MAX_RECORD_MS) finish(true);
    };
  }

  /** Tap the face: start hands-free listening / pause it / interrupt the robot. */
  async function tap() {
    if (state === "busy" || speaking) {
      cancel();
      return;
    }
    if (listening) {
      stopListening();
      setState("idle");
      latest.current.emote("sleepy");
      return;
    }
    setError("");
    try {
      await startListening();
      latest.current.emote("happy");
    } catch (e) {
      stopListening();
      setError(
        e instanceof DOMException && e.name === "NotAllowedError"
          ? "micDenied"
          : e instanceof Error
            ? e.message
            : "networkError",
      );
    }
  }

  /** Stop talking/thinking but keep listening. */
  const cancel = useCallback(() => {
    generation.current++;
    stopSpeaking();
    blocked.current = false;
    cooldownUntil.current = Date.now() + COOLDOWN_AFTER_SPEAK_MS;
    setState("idle");
    latest.current.emote("happy");
  }, []);

  useEffect(() => {
    alive.current = true;
    const tokenRef = generation;
    return () => {
      alive.current = false;
      tokenRef.current++;
      if (processor.current) processor.current.onaudioprocess = null;
      stream.current?.getTracks().forEach((track) => track.stop());
      void audioCtx.current?.close();
      player.current?.pause();
      if (typeof speechSynthesis !== "undefined") speechSynthesis.cancel();
    };
  }, []);

  /** Robot speaks on its own (Pomodoro end, reminders). Skipped while busy. */
  const say = useCallback(
    (line: string, lang?: string) => {
      if (blocked.current || capturing.current) return;
      setError("");
      setText(line);
      void speak(line, lang || latest.current.language, generation.current);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- speak reads refs
    [],
  );

  /** Cycle the speech language (restarts listening with the new engine). */
  function setSpeechMode(mode: SpeechMode) {
    speechModeRef.current = mode;
    googleOff.current = false;
    try {
      localStorage.setItem("speech-lang", mode);
    } catch {}
    dispatchEvent(new Event("speech-lang"));
    if (listening) {
      stopListening();
      void startListening().catch(() => {});
    }
  }

  return {
    speechMode,
    setSpeechMode,
    tap,
    cancel,
    say,
    state,
    listening,
    heard,
    text,
    error,
    confirmation,
    speaking,
  };
}
