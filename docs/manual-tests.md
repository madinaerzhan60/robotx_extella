# Manual acceptance

## Local demo
- Create a task with description, priority, due date and reminder; reload, edit, complete, uncomplete, delete.
- Verify an empty title cannot submit and dates survive edits.
- Leave a reminder due while another screen is open; verify one toast. Deny notifications and verify toast still works.
- Change name, robot name, language (kk/ru/en), text size, contrast, motion and voice. Reload and check persistence.
- Add/edit/delete memory. Verify empty memory is rejected.
- Start work/break timer, reload, open another tab and robot face. Verify work uses focus and stopped/completed sessions are recorded.
- Open Settings robot controls. Move mock robot; attempt another move while busy. Stop, reload and verify movement remains locked; unlock explicitly.
- Test 390px and 1280px widths, light/dark system themes, keyboard tab order and visible focus rings.
- With reduced motion enabled, verify nonessential face drift and blinking stop.
- In portrait robot mode verify rotation overlay and emergency stop remain accessible. In landscape verify six debug expressions, screen wake lock and fullscreen when supported.

## Live Supabase (requires setup)
- Magic-link sign-in and sign-out; signed-out dashboard redirects to login.
- Two accounts cannot read or change each other's tasks, conversations, messages, memories, profiles or command logs.
- Attempt unauthenticated API calls: rejected. Attempt invalid mutation and cross-origin POST: rejected.
- Confirm database tasks/settings/session changes survive another browser session.
- Insert >50 memories for one account; newest 50 remain.

## Live AI — Groq/OpenRouter (requires setup)
- Record a short sentence in each language; verify transcript, response language, history and playback.
- Request a task, reminder and saved memory; verify actual records and action result confirmations.
- Request an ambiguous date; verify clarification rather than an invented time.
- Deny microphone, disable network, exhaust/limit quota, configure invalid model IDs. Verify short error text and idle recovery.
- Cancel while recording, waiting or speaking; ensure microphone indicator and audio stop.
- Disable voice, then verify text-only reply. Force TTS failure; verify matching browser voice or large text fallback.
- Verify browser requests never contain Groq/OpenRouter API keys.

## Physical hardware (requires firmware and broker)
- Verify scoped wss credentials and fresh status heartbeat before Connected state.
- Verify direction, hard caps, duration timeout, two-command rate limit and busy rejection.
- Disconnect network or stop heartbeat during motion; firmware stops within its independent deadline.
- Press emergency stop during motion and when broker is offline. Firmware auto-stop must still work.
- Confirm firmware latch needs deliberate local reset. Reconnecting never resumes old motion.
- Inspect accepted/rejected/dispatched/stopped audit records; dispatch does not prove motor completion.
