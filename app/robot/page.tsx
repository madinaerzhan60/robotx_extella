"use client";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { useI18n } from "@/lib/i18n/provider";
import { useVoice } from "@/lib/hooks/useVoice";
import { usePomodoro, startPomodoro } from "@/lib/hooks/usePomodoro";
import type { TimerState } from "@/lib/hooks/usePomodoro";
import { useRobot } from "@/lib/hooks/useRobot";
import {
  emergencyStop,
  pairRobot,
  robotEmotion,
  robotTransportKind,
  sendMovement,
  type WifiAction,
} from "@/lib/robot";
import { useVision } from "@/lib/hooks/useVision";
import { useRouter } from "next/navigation";
import { Eye, EyeOff, LayoutGrid } from "lucide-react";
import { RobotFace } from "@/components/face/RobotFace";
import { emotions, type Emotion } from "@/components/face/emotions";
import { EmergencyStop } from "@/components/robot/EmergencyStop";
import { useEmotion } from "@/lib/hooks/useEmotion";
import { useWakeLock } from "@/lib/hooks/useWakeLock";
import { useStore } from "@/lib/store";
import { pickLine } from "@/lib/i18n/phrases";
import { almatyDay, dailyBrief, needsBrief } from "@/lib/assistant";

const BRIEF_KEY = "daily-brief";
const SPEECH_MODES = ["auto", "kk", "ru", "en"] as const;
const SPEECH_LABELS = { auto: "АВТО", kk: "ҚАЗ", ru: "РУС", en: "ENG" };

function readEyes() {
  try {
    return localStorage.getItem("robot-eyes") !== "off";
  } catch {
    return true;
  }
}
function writeEyes(on: boolean) {
  try {
    localStorage.setItem("robot-eyes", on ? "on" : "off");
  } catch {
    /* in-memory only */
  }
  dispatchEvent(new Event("robot-lock"));
}

let fallbackLock = false;
function readLock() {
  try {
    return localStorage.getItem("robot-estop") === "true";
  } catch {
    return fallbackLock;
  }
}
function writeLock(value: boolean) {
  fallbackLock = value;
  try {
    localStorage.setItem("robot-estop", String(value));
  } catch {
    /* The in-memory stop remains available without storage. */
  }
  dispatchEvent(new Event("robot-lock"));
}
function subscribe(callback: () => void) {
  addEventListener("storage", callback);
  addEventListener("robot-lock", callback);
  return () => {
    removeEventListener("storage", callback);
    removeEventListener("robot-lock", callback);
  };
}

/**
 * Body moves of the Wi-Fi robot. "happy" is also the resting face (set every
 * time the mic restarts), so the nod comes only from a real AI answer
 * (the "robot-reply" event), never from the face itself.
 */
const BODY_MOVES: Partial<Record<Emotion, WifiAction>> = {
  excited: "happy",
  angry: "wiggle",
};
const REPLY_MOVES: Partial<Record<Emotion, WifiAction>> = {
  happy: "nod",
  excited: "happy",
  angry: "wiggle",
};
const envTransport = () => process.env.NEXT_PUBLIC_ROBOT_TRANSPORT || "mock";

/** Phone = robot face. Landscape, black, full screen. Tap the face to talk. */
export default function Robot() {
  const { t } = useI18n();
  const store = useStore();
  const { emotion, interact } = useEmotion();
  // Emotion on the face + a matching body move on the Wi-Fi robot.
  const lastBodyMove = useRef(0);
  const bodyMove = useCallback((move: WifiAction | undefined) => {
    if (!move || readLock()) return;
    if (Date.now() - lastBodyMove.current < 5000) return; // no spam
    lastBodyMove.current = Date.now();
    robotEmotion(move);
  }, []);
  const react = useCallback(
    (next?: Emotion) => {
      interact(next);
      // Pomodoro, reminders, phone caught: excited / angry only.
      bodyMove(next ? BODY_MOVES[next] : undefined);
    },
    [interact, bodyMove],
  );
  // AI answered: nod when happy, spin when excited, wiggle when angry.
  useEffect(() => {
    const onReply = (event: Event) =>
      bodyMove(REPLY_MOVES[(event as CustomEvent<Emotion>).detail]);
    addEventListener("robot-reply", onReply);
    return () => removeEventListener("robot-reply", onReply);
  }, [bodyMove]);
  const locked = useSyncExternalStore(subscribe, readLock, () => false);
  const debug = useSyncExternalStore(
    subscribe,
    () => new URLSearchParams(location.search).get("debug") === "1",
    () => false,
  );
  const [linkError, setLinkError] = useState("");
  const voice = useVoice(react);
  const pomodoro = usePomodoro();
  const robot = useRobot(); // connects the transport on load
  const eyesOn = useSyncExternalStore(subscribe, readEyes, () => true);
  const transportKind = useSyncExternalStore(
    subscribe,
    robotTransportKind,
    envTransport,
  );
  const ble = transportKind === "ble";
  const linked = ble || transportKind === "wifi";
  useWakeLock();
  const router = useRouter();
  const lastTimer = useRef<TimerState | null>(null);
  const { say, voiceLanguage } = voice;

  // Pomodoro cycle: when focus time ends the robot celebrates and starts a break.
  useEffect(() => {
    const previous = lastTimer.current;
    lastTimer.current = pomodoro.state;
    if (!previous || pomodoro.state) return;
    const finished = previous.end <= Date.now() + 2000; // not stopped early
    if (!finished || locked) return;
    // Praise in the language the user last spoke (the session itself is saved by usePomodoro).
    const lang = voiceLanguage();
    if (previous.type === "work") {
      react("excited");
      say(pickLine("pomodoroDone", lang, { minutes: previous.minutes }), lang);
      startPomodoro(5, "break");
    } else {
      react("happy");
      say(pickLine("breakDone", lang), lang);
    }
  }, [pomodoro.state, react, say, voiceLanguage, locked]);

  // Reminders are spoken out loud.
  useEffect(() => {
    const onReminder = (event: Event) => {
      if (locked) return;
      react("excited");
      say(`${t.reminder}: ${(event as CustomEvent<string>).detail}`);
    };
    addEventListener("robot-reminder", onReminder);
    return () => removeEventListener("robot-reminder", onReminder);
  }, [react, say, t, locked]);

  useEffect(() => {
    const mood = new URLSearchParams(location.search).get("emotion");
    const timer = setTimeout(() => {
      if (emotions.includes(mood as Emotion)) react(mood as Emotion);
    }, 0);
    return () => {
      clearTimeout(timer);
    };
  }, [react]);

  async function goFullscreen() {
    if (document.fullscreenElement) return;
    try {
      await document.documentElement.requestFullscreen({
        navigationUI: "hide",
      });
      const orientation = screen.orientation as ScreenOrientation & {
        lock?: (mode: string) => Promise<void>;
      };
      await orientation.lock?.("landscape");
    } catch {
      /* Not critical: user can rotate the phone manually. */
    }
  }

  /**
   * First launch of the day: the robot reads today's plan. It waits for the first
   * tap because phones only let a page speak after the user touched it.
   */
  function morningBrief() {
    try {
      if (
        locked ||
        store.loading ||
        !needsBrief(localStorage.getItem(BRIEF_KEY))
      )
        return;
      localStorage.setItem(BRIEF_KEY, almatyDay());
    } catch {
      return;
    }
    const lang = voiceLanguage();
    say(
      dailyBrief(
        store.data.tasks,
        lang,
        store.data.profiles[0]?.display_name || "",
      ),
      lang,
    );
  }

  function talk() {
    void goFullscreen();
    const starting =
      !voice.listening && voice.state === "idle" && !voice.speaking;
    void voice.tap().then(() => {
      if (starting) morningBrief();
    });
  }

  function stop() {
    writeLock(true);
    voice.cancel();
    emergencyStop();
  }
  function unlock() {
    writeLock(false);
    react();
  }

  async function connect() {
    setLinkError("");
    try {
      await pairRobot();
    } catch (e) {
      if (e instanceof Error && e.name === "NotFoundError") return; // picker closed
      setLinkError(
        e instanceof Error && e.message === "bleUnsupported"
          ? "bleUnsupported"
          : e instanceof Error && e.message === "wifiFailed"
            ? "wifiFailed"
            : "bleFailed",
      );
    }
  }

  const studying = pomodoro.state?.type === "work" && voice.state === "idle";

  // Robot eyes: catch a phone during focus time, turn to face the user.
  const vision = useVision({
    // Always watching while 👁 is on (not only during Pomodoro).
    watchPhone: eyesOn && !locked,
    follow:
      eyesOn &&
      !locked &&
      linked &&
      robot.connected &&
      voice.state === "idle" &&
      !voice.speaking,
    onPhone: () => {
      react("angry");
      // Language of the user's last message (or settings); never the same line twice in a row.
      const lang = voiceLanguage();
      say(pickLine("phoneCaught", lang), lang);
    },
    onTurn: (action) => {
      try {
        sendMovement({ action, speed: 35, duration_ms: 180 });
      } catch {
        /* robot busy or locked: skip this turn */
      }
    },
  });
  const shown: Emotion = locked
    ? "focus"
    : studying && emotion === "happy"
      ? "focus"
      : emotion;
  const mm = String(Math.floor(pomodoro.remaining / 60)).padStart(2, "0");
  const ss = String(pomodoro.remaining % 60).padStart(2, "0");
  const subtitle = voice.error
    ? t[voice.error as keyof typeof t] || t.networkError
    : linkError
      ? t[linkError as keyof typeof t]
      : voice.phase === "transcribing"
        ? t.recognizing
        : voice.phase === "thinking"
          ? t.thinkingNow
          : voice.text || (!voice.listening ? t.tapToListen : "");

  return (
    <main className={`robot-screen ${locked ? "is-stopped" : ""}`}>
      {/* Visible, but faint: tap to go back to the dashboard */}
      <button
        className="exit-button"
        aria-label={t.exit}
        onClick={() => {
          if (document.fullscreenElement) void document.exitFullscreen();
          router.push("/dashboard");
        }}
      >
        <LayoutGrid size={22} strokeWidth={1.75} />
      </button>

      {/* Top bar: timer + robot link */}
      {voice.listening && (
        <span
          className={`mic-dot ${voice.state === "recording" ? "is-hearing" : ""}`}
          aria-label={t.listening}
        />
      )}
      <button
        className={`eyes-button vision-${vision.status} ${vision.phoneSeen ? "sees-phone" : ""}`}
        aria-label={eyesOn ? t.eyesOff : t.eyesOn}
        aria-pressed={eyesOn}
        onClick={() => writeEyes(!eyesOn)}
      >
        {eyesOn ? (
          <Eye size={22} strokeWidth={1.75} />
        ) : (
          <EyeOff size={22} strokeWidth={1.75} />
        )}
      </button>
      {/* Speech language: АВТО → ҚАЗ → РУС */}
      <button
        className={`lang-button mode-${voice.speechMode}`}
        aria-label={t.speechLanguage}
        onClick={() =>
          voice.setSpeechMode(
            SPEECH_MODES[
              (SPEECH_MODES.indexOf(voice.speechMode) + 1) % SPEECH_MODES.length
            ],
          )
        }
      >
        {SPEECH_LABELS[voice.speechMode]}
      </button>
      <div className="face-hud">
        {pomodoro.state && (
          <span className="face-timer">
            {pomodoro.state.type === "work" ? t.focusTimer : t.pomodoro} {mm}:
            {ss}
          </span>
        )}
      </div>
      {linked && (
        <div className="face-link">
          {robot.connected ? (
            <span className="link-pill is-on">
              <i /> {t.connected}
              {robot.battery !== undefined ? ` · ${robot.battery}%` : ""}
            </span>
          ) : (
            <button className="link-pill" onClick={connect}>
              <i /> {ble ? t.connectRobot : t.connectRobotWifi}
            </button>
          )}
        </div>
      )}

      <button
        className="face-tap"
        aria-label={t.hello}
        disabled={locked}
        onClick={talk}
      >
        <RobotFace emotion={shown} speaking={voice.speaking} />
      </button>

      <div className="voice-output" role="status" aria-live="polite">
        {voice.heard && !voice.error && (
          <span className="heard">«{voice.heard}»</span>
        )}
        {subtitle}
        {voice.confirmation && <small>{voice.confirmation}</small>}
      </div>

      <EmergencyStop locked={locked} onStop={stop} onUnlock={unlock} />

      {debug && (
        <div className="debug-panel" aria-label={t.debug}>
          {emotions.map((mood) => (
            <button
              disabled={locked}
              aria-pressed={emotion === mood}
              key={mood}
              onClick={() => react(mood)}
            >
              {t[mood]}
            </button>
          ))}
        </div>
      )}
      <div className="rotate-overlay">
        <h1>{t.rotate}</h1>
        <p>{t.landscape}</p>
      </div>
    </main>
  );
}
