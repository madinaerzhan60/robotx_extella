# ESP32 protocol

## Bluetooth (default, `NEXT_PUBLIC_ROBOT_TRANSPORT=ble`)

The Android phone (Chrome) connects straight to the ESP32 over Bluetooth Low Energy. No Wi-Fi, broker or IP addresses. Works from the https (Vercel) site. Firmware: `firmware/study_buddy_ble/study_buddy_ble.ino`.

- Device name starts with `StudyBuddy`.
- Service (Nordic UART): `6e400001-b5a3-f393-e0a9-e50e24dcca9e`
- RX, phone → ESP32 (write without response): `6e400002-b5a3-f393-e0a9-e50e24dcca9e`
- TX, ESP32 → phone (notify): `6e400003-b5a3-f393-e0a9-e50e24dcca9e`

Short text messages (fit one 20-byte BLE packet):

| Message | Meaning |
| --- | --- |
| `F,30,750` | forward, speed 0–60, duration 0–3000 ms |
| `B,…` `L,…` `R,…` `SL,…` `SR,…` | backward, left, right, spin_left, spin_right |
| `X` | emergency stop (latched until the BOOT button is pressed) |
| `H` | heartbeat every 500 ms; firmware stops after 2 s without it |
| `S:idle:80` | ESP32 → phone status (state, optional battery %) |

Test without the app: install **nRF Connect** on Android, connect to `StudyBuddy`, write the text `F,40,800` to the RX characteristic.

The same safety rules below (deadline auto-stop, heartbeat timeout, latched e-stop, motors off on boot/disconnect) apply.

## MQTT (optional alternative)

Transport: MQTT over TLS/WebSockets in the web app; firmware may use MQTT/TLS directly. Set NEXT_PUBLIC_MQTT_TOPIC_PREFIX (default robot) and NEXT_PUBLIC_ROBOT_ID. Use a unique device ID per physical robot and scoped broker ACLs.

| Topic | Direction | QoS | Retained |
| --- | --- | --- | --- |
| robot/{id}/cmd | App → firmware | 0 | false |
| robot/{id}/estop | App → firmware | 1 | false |
| robot/{id}/heartbeat | App → firmware, every 500 ms | 0 | false |
| robot/{id}/status | Firmware → app, every 500 ms | 0 | false |

Command: `{"action":"forward","speed":30,"duration_ms":750}`.
Actions: forward, backward, left, right, spin_left, spin_right, stop.
Status: `{"state":"idle","battery":80}`. Battery optional, percent.
Emergency stop: `{"action":"stop","speed":0,"duration_ms":0}`.
Heartbeat: `{"at":1795000000000}` (milliseconds; freshness measured by local receipt).

Required firmware behavior:
- Motors default to stopped on boot, reconnect, malformed input, or transport loss.
- Reject invalid commands; cap speed at 60% and duration at 3000 ms independently of the app.
- Start a monotonic auto-stop deadline for EVERY movement; stop at duration_ms even if the network disappears.
- Stop after two seconds without an app heartbeat. Heartbeats never extend a motion deadline.
- Emergency stop preempts motor work immediately, clears the firmware queue, and latches the motors off.
- Hardware must provide a deliberate local reset for its emergency-stop latch. The app’s unlock only resets its own lock and does not reset the firmware latch.
- Never retain motion messages. Discard stale/queued work on reconnect; do not resume a previous command.
- Publish status continuously. App connection status requires a recent firmware heartbeat, not merely a broker connection.
- Implement left/right as short differential turns; spin_left/spin_right counter-rotate wheels.

The app permits no pending motion queue: new movement while a command runs is rejected. Stop always preempts this rule and rate limiting. Client-side validation is not a substitute for firmware limits or a physical emergency stop. Audit status executed means dispatched to transport; it is not proof that the firmware completed movement.

Mock transport supports the same deadline and stop semantics. The widget shows relative motion; it is not odometry.
