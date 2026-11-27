# Study Buddy

AI desk robot for students: an Android phone is the face, an ESP32 drives the wheels.

Next.js student companion dashboard and phone-based robot face. Phases 1–6 are implemented locally. Live Supabase, Groq, Bluetooth, and hardware acceptance require your credentials/devices; they have not been exercised in this workspace. No deployment has been performed.

## Local setup

Use Node.js 20.9+ (Node 24 recommended).

```sh
npm install
cp .env.example .env.local
npm run dev
```

Open http://localhost:3000/dashboard. With no Supabase credentials, the app runs a clearly labeled local demo: tasks, settings, memory, reminders, and completed Pomodoro sessions persist in this browser. Local demo data is never uploaded automatically after connecting Supabase. Conversations require live AI; no fabricated responses are shown.

## Account setup

1. Create a Supabase project and apply `supabase/migrations/0001_init.sql` once using the SQL editor or Supabase CLI. All seven tables use RLS. No service-role key is required.
2. Fill `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY`. Restart the app.
3. Enable email sign-in. Allow `http://localhost:3000/auth/callback` and your deployed equivalent in Authentication URL configuration. Configure the Site URL and SMTP.
4. Request a magic link at `/login`, open it in the same browser/device. The database trigger creates the profile.

Configured dashboard and robot pages require sign-in. Every data/AI handler independently verifies the user. Data mutations validate with Zod and check same-origin requests. Foreign keys prevent messages being attached to another account's conversation. Memory is capped at 50 per account.

## Free AI setup (Groq + OpenRouter)

Server-only variables in `.env.local` and on Vercel:

- `GROQ_API_KEY` — free key from https://console.groq.com/keys (no card). Used for chat (`GROQ_CHAT_MODEL`, default `openai/gpt-oss-120b`) and speech-to-text (`GROQ_STT_MODEL`, default `whisper-large-v3`).
- `OPENROUTER_API_KEY` — optional fallback from https://openrouter.ai/keys, used automatically when Groq returns an error or hits its limit (`OPENROUTER_CHAT_MODEL`, default `openrouter/free`).

Text-to-speech uses the phone's built-in voices (free). If the phone has no Kazakh voice, a Russian voice reads the Kazakh text.

Code: `lib/ai/llm.ts` (providers + fallback), `lib/ai/prompt.ts` (persona + JSON contract), `app/api/chat`, `app/api/stt`. Replies are validated with Zod; invalid actions are dropped while the reply text survives.

## Robot face and Bluetooth

1. On the Android phone open `/robot` in Chrome (the site must be https, e.g. Vercel, or localhost).
2. Tap the face once: it goes full screen and starts listening. Tap again to send.
3. Tap **Подключить робота** (top right) and choose `StudyBuddy`.
4. Hold the top-left corner for 2 s to return to the dashboard. Add `?debug=1` to preview all emotions.

Firmware for the ESP32: `firmware/study_buddy_ble/study_buddy_ble.ino` (Arduino IDE, board "ESP32 Dev Module"). Protocol: `docs/esp32-protocol.md`.

The server executes task/reminder/memory actions. The client confirms dispatch of Pomodoro/movement actions. Error states appear as short text and the face returns to idle. Replies are saved before actions execute; failed actions are explicitly marked, so do not treat the spoken reply as an action receipt.

TTS PCM is wrapped in a WAV response. Playback drives the mouth using Web Audio amplitude; unsupported audio analysis uses oscillation. On TTS failure, an exact kk-KZ/ru-RU/en-US browser voice is used. If no matching voice exists, the reply remains large text. Browser audio autoplay restrictions may require another user gesture. Microphone and screen wake lock need HTTPS on phones (localhost works on desktop).

## Daily use

- Tasks: add/edit/complete/delete; set due and reminder dates. Dates entered in forms use the device timezone and are stored as UTC. Today uses Asia/Almaty.
- Reminders: due tasks trigger a toast while any app screen is open. Optionally allow system notifications in Settings. There is no push server.
- Pomodoro: configure 5–60 minute work and 1–30 minute break sessions. Timers survive reloads and sync the robot face on the same browser/device using localStorage and storage events. Cross-device realtime synchronization is not included. Keep an app screen open to finalize sessions.
- History: search message text or conversation titles. Expand a conversation to read its messages. The current view loads up to 500 recent messages; older history pagination is not included.
- Memory: add/edit/delete facts. Settings: display and robot names, default language, voice on/off, text size, high contrast, reduced motion, notification permission, sign-out.
- Robot face: tap to record, tap again to submit. Tap while processing to cancel playback/client work; server work already submitted may finish. Hold the top-left corner for two seconds to exit (keyboard: Enter). `/robot?debug=1` exposes all six emotions.

## Robot control

Default `NEXT_PUBLIC_ROBOT_TRANSPORT=mock`. Settings includes a virtual robot with manual controls. Commands are Zod-validated, capped to 60% / 3000 ms, rate limited to two per second, and new commands are rejected during movement (no pending queue). Immediate stop bypasses the rate limit and clears the active motion. Local demo audit keeps the latest 200 records; configured accounts log to `robot_commands`.

To connect hardware, set transport to `mqtt`, a `wss://` broker URL, credentials, robot ID and optional topic prefix. Restart after changing NEXT_PUBLIC variables. Set server `ROBOT_MAX_SPEED` / `ROBOT_MAX_DURATION_MS` for stricter limits; MQTT movement stays disabled until these account-protected limits load. The broker connection alone is not counted as robot connectivity: recent firmware status is required.

MQTT credentials in the client are acceptable for the MVP only with a broker ACL limited to this robot's topics. No production fleet authentication is included. Firmware must enforce its own deadlines, heartbeat loss stop, and physical emergency stop. Read [ESP32 protocol](docs/esp32-protocol.md). The app unlock cannot reset a firmware stop latch.

## Validation

```sh
npm run lint
npm run typecheck
npm run test
npm run build
```

Vitest covers unsafe movement, rate limiting, configured caps, lock behavior, malformed AI actions, reply preservation, and schema requirements. Manual acceptance: [docs/manual-tests.md](docs/manual-tests.md).

Next.js uses Webpack here because the available execution environment does not permit Turbopack helper processes. Golos Text is downloaded by next/font at build time and then self-hosted; allow access to Google Fonts during builds. The emitted font files were checked for ә ғ қ ң ө ұ ү һ і and uppercase equivalents.

## Demo script

1. Open Today and add a task with a reminder one minute away.
2. Edit/complete the task, then restore todo status. Allow the reminder toast.
3. Save a name and language in Settings. Open Memory and add a fact.
4. Start Pomodoro; open the robot face and verify focus. Stop the timer and review its session.
5. In Settings, unlock the mock robot, move it, press STOP, and verify motion is locked until explicit unlock.
6. With live credentials: request a reminder by voice, check its action receipt, Tasks, History, and the database audit.

Deploy with Vercel using the same environment variables and the correct Supabase callback. No service worker/offline cache is installed: local UI data persists, but AI and account data need network access.
