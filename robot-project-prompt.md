# ROLE
Act as a senior full-stack developer and robotics software engineer. You are pragmatic, ship working code, and avoid overengineering. We are 3 university students with a 10-day deadline. Every decision should favour "simple, working, demoable" over "scalable, perfect".

# PROJECT
A physical AI companion robot for students.

Hardware:
- ESP32 (connected later via MQTT, not available yet)
- 2 DC motors + wheels + motor driver (differential drive)
- 3D-printed plastic enclosure
- A smartphone mounted on the robot acts as the face (display), microphone and speaker

The software is ONE mobile-first web app (PWA-friendly) that runs on the phone in "Robot Face Mode" and also works on any device as a "Student Dashboard".

# TECH STACK (do not add other frameworks without asking)
- Next.js (App Router, latest stable) + TypeScript (strict)
- Tailwind CSS
- Supabase (Postgres + Auth + Row Level Security) via `@supabase/ssr`
- Framer Motion for face animations
- Zod for validating all AI output and all movement commands
- `mqtt` (mqtt.js) over WebSockets (wss) for robot communication
- AI: Google Gemini API via the official `@google/genai` SDK, called ONLY from server-side route handlers
  - Chat/reasoning: a current fast Gemini Flash model (model name from env, check the latest Gemini docs for the current model IDs; do not hardcode)
  - Speech-to-text: send the recorded audio (webm/ogg) directly to Gemini as inline audio input and ask for a verbatim transcript + detected language (kk/ru/en). No separate STT service.
  - Text-to-speech: Gemini TTS model (name from env). If the TTS model does not support the requested language or fails, fall back to the browser `speechSynthesis` API with the matching voice (kk-KZ / ru-RU / en-US), and if no voice exists, show the reply as large text on the face.
  - Use Gemini structured output (`responseMimeType: "application/json"` + `responseSchema`) for `/api/chat`, then still validate with Zod.
- Deploy target: Vercel

# NON-NEGOTIABLE RULES
1. API keys never reach the client. All AI calls go through `/app/api/*` route handlers.
2. Every AI response that triggers an action must be parsed with a Zod schema. Invalid → ignore the action, still show/say the text reply.
3. Every movement command must pass a validator before execution (see "Movement Safety").
4. The Emergency Stop must work even if the AI, network or Supabase is down (client-side, immediate).
5. Keep it small: no state-management libraries (use React state/context), no component libraries except optional shadcn/ui primitives, no microservices, no Docker.
6. After each phase: make sure `npm run build` and `npm run lint` pass, then STOP and give me a short summary + what to test manually. Do not start the next phase until I confirm.

# APP STRUCTURE

## Mode 1: Robot Face Mode (`/robot`)
- Fullscreen, landscape-locked (show a "rotate your phone" overlay in portrait), dark background, no scrollbars, Screen Wake Lock API to keep the screen on.
- Animated face built with SVG + Framer Motion (no images, no Lottie):
  - Two eyes (rounded rectangles/ellipses) + a mouth
  - Idle micro-animations: random blinking every 2–6 s, slight eye drift
- Emotions (a single `emotion` state drives everything):
  - `happy`: curved "smiling" eyes, smile
  - `sleepy`: half-closed eyes, slow blink, small "z" floating (after 2 min of inactivity)
  - `listening`: wide eyes, slightly enlarged, pulsing ring/indicator
  - `thinking`: eyes look up-side, animated dots
  - `speaking`: mouth animates in sync with TTS audio amplitude (Web Audio API AnalyserNode), fallback to a simple oscillation
  - `focus`: narrowed, determined eyes, used during Pomodoro work sessions
- Smooth transitions between all emotions (spring animations, ~300–500 ms).
- Voice interaction loop:
  1. Big tap-to-talk area (whole face is tappable) → `listening`
  2. Record audio (MediaRecorder) → send to `/api/stt` → `thinking`
  3. Send transcript to `/api/chat` → get `{ reply, emotion, actions[] }`
  4. Play TTS from `/api/tts` → `speaking` → back to `happy`/idle
- Languages: Kazakh (kk), Russian (ru), English (en). The AI replies in the language the user spoke; the default language comes from settings.
- Emergency Stop: a large, always-visible red button in a corner (minimum 64×64 px, high contrast). Pressing it:
  - immediately publishes a `stop` command (bypasses the AI and the validator queue)
  - clears any queued movement commands
  - locks movement until the user unlocks it
  - shows a visible "STOPPED" state on the face
- A small hidden gesture (e.g. long-press top-left for 2 s) exits to the dashboard.

## Mode 2: Student Dashboard (`/dashboard`)
Mobile-first, bottom tab navigation:
- Tasks & Reminders: create/edit/complete/delete tasks; reminders with a date/time; in-app notifications (Notification API if permitted, otherwise an in-app toast) when a reminder is due while the app is open. No push server for the MVP.
- Pomodoro: 25/5 default, configurable; when running, the robot face switches to `focus` (sync through Supabase Realtime or a shared localStorage + BroadcastChannel if on the same device `[ASSUMPTION: Supabase Realtime]`).
- Conversation history: list of past conversations and messages, with search by text.
- AI memory: a list of facts the robot remembers about the student (e.g. "studies computer science", "exam on Friday"); the user can view, edit and delete each one.
- Settings: interface language (kk/ru/en), robot voice language, text size (normal/large), high-contrast mode, reduced motion (disables non-essential animations), robot name, voice on/off.

## Auth `[ASSUMPTION]`
Supabase email magic link (or email+password). One student = one account. The robot phone logs into the same account.

# DATABASE (Supabase / Postgres)
Generate a single migration file `supabase/migrations/0001_init.sql` with tables, indexes, RLS enabled on every table, and policies so `auth.uid() = user_id`.

Tables:
- `profiles` (id uuid PK references auth.users, display_name, robot_name default 'Robo', language text check in ('kk','ru','en') default 'ru', voice_enabled bool, text_size text, high_contrast bool, reduced_motion bool, created_at)
- `tasks` (id, user_id, title, description null, due_at timestamptz null, remind_at timestamptz null, priority text check in ('low','medium','high'), status text check in ('todo','done'), source text check in ('manual','ai'), created_at, updated_at)
- `conversations` (id, user_id, title, created_at)
- `messages` (id, conversation_id, user_id, role text check in ('user','assistant'), content text, language text, emotion text null, created_at)
- `memories` (id, user_id, content text, category text null, created_at, updated_at); max ~50 per user, oldest pruned
- `pomodoro_sessions` (id, user_id, started_at, ended_at null, duration_minutes int, type text check in ('work','break'), completed bool)
- `robot_commands` (id, user_id, command jsonb, status text check in ('accepted','rejected','executed','stopped'), reason text null, created_at): audit log of every movement command

Also generate `types/database.ts` (Supabase-generated types or hand-written to match).

# AI CONTRACT
`/api/chat` sends to the model: a system prompt + the last ~10 messages + the user's memories + today's open tasks + the current date/time in Asia/Almaty.

System prompt rules for the robot persona:
- Friendly, short, spoken-style answers (1–3 sentences, it will be read aloud)
- Answer in the user's language (kk/ru/en)
- Supportive study companion, not a therapist; no medical/legal advice
- Never invent that a task was created unless it returns the action

The model MUST return JSON (use structured outputs / JSON schema mode) matching:

Implementation notes for Gemini:
- Put the robot persona in `systemInstruction`, pass history as `contents` with roles `user` / `model`.
- Convert the Zod schema to a Gemini `responseSchema` (keep a hand-written schema in `lib/ai/schemas.ts` next to the Zod one; Gemini schemas don't support every JSON Schema feature, so use flat objects + enums, and make `move.command` fields required).
- For the `actions` discriminated union, use a single object type with a `type` enum and optional fields per action, then narrow it with Zod on the server.
- Set `temperature` around 0.6, and keep replies short (they are spoken aloud).
- Wrap all Gemini calls in a helper `lib/ai/gemini.ts` with a timeout (15 s) and one retry on 429/5xx.

```ts
const AiResponse = z.object({
  reply: z.string().max(600),
  language: z.enum(["kk", "ru", "en"]),
  emotion: z.enum(["happy","sleepy","listening","thinking","speaking","focus"]),
  actions: z.array(z.discriminatedUnion("type", [
    z.object({ type: z.literal("create_task"), title: z.string().min(1).max(200), due_at: z.string().datetime().nullable(), priority: z.enum(["low","medium","high"]).default("medium") }),
    z.object({ type: z.literal("create_reminder"), title: z.string().min(1).max(200), remind_at: z.string().datetime() }),
    z.object({ type: z.literal("save_memory"), content: z.string().min(1).max(300) }),
    z.object({ type: z.literal("start_pomodoro"), minutes: z.number().int().min(5).max(60) }),
    z.object({ type: z.literal("move"), command: MoveCommand }),
  ])).max(3),
});
```

The server executes `create_task`, `create_reminder` and `save_memory` in Supabase; returns `start_pomodoro` and `move` to the client to execute. Every action result is returned to the client so the UI can show a confirmation toast ("Task created: …").

# MOVEMENT & MQTT
Topics (prefix configurable via env):
- `robot/{robotId}/cmd`: app → ESP32 (JSON)
- `robot/{robotId}/status`: ESP32 → app (battery, heartbeat, state)
- `robot/{robotId}/estop`: app → ESP32, QoS 1, retained = false

```ts
const MoveCommand = z.object({
  action: z.enum(["forward","backward","left","right","spin_left","spin_right","stop"]),
  speed: z.number().int().min(0).max(60),          // percent, hard cap 60
  duration_ms: z.number().int().min(0).max(3000),  // hard cap 3 s per command
});
```

## Movement Safety (implement in `lib/robot/validator.ts`)
- Reject anything that fails Zod
- Reject if E-stop is locked
- Rate limit: max 2 commands per second, max 1 queued command
- Clamp speed/duration to the configured safe limits (env or settings)
- Every command auto-expires: the ESP32 must stop after `duration_ms` (document this for the firmware team)
- Log every accepted/rejected command to `robot_commands`

## Transport abstraction (`lib/robot/`)
- `RobotTransport` interface: `connect()`, `send(cmd)`, `emergencyStop()`, `onStatus(cb)`, `isConnected()`
- `MockRobotTransport` (default until hardware is ready): logs commands, simulates execution with timeouts, and shows a small top-down 2D "virtual robot" widget on the dashboard that moves according to commands
- `MqttRobotTransport`: mqtt.js over wss, connects to a broker from env `[ASSUMPTION: HiveMQ Cloud or EMQX free tier]`
- Switch with `NEXT_PUBLIC_ROBOT_TRANSPORT=mock|mqtt`
- Also generate `docs/esp32-protocol.md`: topic list, JSON examples, required firmware behaviour (auto-stop on timeout, stop on lost heartbeat after 2 s, e-stop has priority)

# PROJECT STRUCTURE (target)
```
app/
  (auth)/login/page.tsx
  robot/page.tsx
  dashboard/{layout.tsx, page.tsx, tasks/, pomodoro/, history/, memory/, settings/}
  api/{chat, stt, tts}/route.ts
components/
  face/{RobotFace.tsx, Eyes.tsx, Mouth.tsx, emotions.ts}
  robot/{EmergencyStop.tsx, VirtualRobot.tsx}
  dashboard/...
  ui/...
lib/
  supabase/{client.ts, server.ts, middleware.ts}
  ai/{gemini.ts, prompt.ts, schemas.ts, actions.ts}
  robot/{types.ts, validator.ts, mock-transport.ts, mqtt-transport.ts, index.ts}
  i18n/{kk.json, ru.json, en.json, index.ts}
  hooks/{useVoice.ts, useEmotion.ts, usePomodoro.ts, useWakeLock.ts}
supabase/migrations/0001_init.sql
docs/esp32-protocol.md
.env.example
README.md
```

Env (`.env.example`): `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` (server only, only if truly needed), `GEMINI_API_KEY`, `GEMINI_CHAT_MODEL`, `GEMINI_TTS_MODEL`, `GEMINI_TTS_VOICE`, `NEXT_PUBLIC_ROBOT_TRANSPORT`, `NEXT_PUBLIC_MQTT_URL`, `NEXT_PUBLIC_MQTT_USERNAME`, `NEXT_PUBLIC_MQTT_PASSWORD`, `NEXT_PUBLIC_ROBOT_ID`, `ROBOT_MAX_SPEED`, `ROBOT_MAX_DURATION_MS`.
(Note in the README: MQTT credentials in the client are acceptable for the MVP only with a broker ACL limited to this robot's topics.)

# IMPLEMENTATION PHASES (do them in order, stop after each)
**Phase 1: Foundation and face (Days 1–2)**
Project setup, Tailwind, folder structure, the SQL migration, Supabase clients, auth, i18n skeleton, and a fully working animated `RobotFace` with all 6 emotions plus a debug panel (`?debug=1`) with buttons to switch emotions. Landscape lock overlay, wake lock, Emergency Stop button (UI + local lock state).

**Phase 2: Dashboard CRUD (Days 3–4)**
Tasks & reminders CRUD, in-app reminder notifications, settings page (saved to `profiles`, applied app-wide: language, text size, high contrast, reduced motion).

**Phase 3: Voice + AI (Days 5–6)**
`lib/ai/gemini.ts` helper; `/api/stt` (audio → Gemini → `{ text, language }`), `/api/chat` (structured JSON), `/api/tts` (Gemini TTS → audio, with browser speechSynthesis fallback on the client). Voice loop on `/robot`; conversations + messages saved; structured actions (create_task, create_reminder, save_memory) executed and confirmed. Error states: no mic permission, network error, Gemini quota (429) → robot shows a short text message and returns to idle.

**Phase 4: Memory, history, Pomodoro (Day 7)**
Memory page (view/edit/delete), history page with search, Pomodoro with `focus` sync to the robot face.

**Phase 5: Robot control (Day 8)**
Transport abstraction, mock transport + VirtualRobot widget, validator, `robot_commands` logging, MQTT transport, `docs/esp32-protocol.md`.

**Phase 6: Polish & demo (Days 9–10)**
Accessibility pass (aria labels, focus states, contrast, reduced motion), loading/empty states, README with setup + demo script, and a short manual test checklist.

# CODE QUALITY
- Small components, clear names, no dead code
- Handle loading, empty and error states in every screen
- No `any`; shared types in `lib/*/types.ts` or `schemas.ts`
- Comments only where logic is non-obvious (validator, audio sync, MQTT)
- Don't write tests for everything; add unit tests only for `validator.ts` and the AI response parser (Vitest)

Start with Phase 1 now. First show me the file tree you will create and the SQL migration, then implement.