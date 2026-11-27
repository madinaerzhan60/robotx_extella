import { MockRobotTransport } from "./mock-transport";
import { MqttRobotTransport } from "./mqtt-transport";
import { BleRobotTransport } from "./ble-transport";
import {
  WifiRobotTransport,
  setWifiHost,
  type WifiAction,
} from "./wifi-transport";
import { MovementValidator } from "./validator";
import type { Move, RobotTransport } from "./types";
let transport: RobotTransport | undefined;
let limits = { speed: 60, duration: 3000 };
let configured = false;
let limitsReady = process.env.NEXT_PUBLIC_ROBOT_TRANSPORT !== "mqtt";
const validator = new MovementValidator();
let busyUntil = 0;
export function getTransport() {
  if (!configured) {
    configured = true;
    void fetch("/api/robot/limits")
      .then(async (response) => {
        if (response.ok) {
          limits = await response.json();
          limitsReady = true;
        }
      })
      .catch(() => {});
  }
  const kind = robotTransportKind();
  return (transport ??=
    kind === "wifi"
      ? new WifiRobotTransport()
      : kind === "mqtt"
        ? new MqttRobotTransport()
        : kind === "ble"
          ? new BleRobotTransport()
          : new MockRobotTransport());
}

const KIND_KEY = "robot-transport";
let urlRead = false;
/**
 * The link can be switched on the phone without redeploying:
 * open /robot?robot=wifi&ip=172.20.10.5 once — it is remembered.
 * (?robot=ble switches back to Bluetooth.)
 */
function readUrlOnce() {
  if (urlRead || typeof window === "undefined") return;
  urlRead = true;
  try {
    const params = new URLSearchParams(location.search);
    const kind = params.get("robot");
    if (kind && ["wifi", "ble", "mqtt", "mock"].includes(kind))
      localStorage.setItem(KIND_KEY, kind);
    const ip = params.get("ip");
    if (ip) setWifiHost(ip);
  } catch {
    /* storage unavailable: fall back to the env setting */
  }
}
export const robotTransportKind = () => {
  readUrlOnce();
  try {
    const saved = localStorage.getItem(KIND_KEY);
    if (saved) return saved;
  } catch {
    /* server render or storage blocked */
  }
  return process.env.NEXT_PUBLIC_ROBOT_TRANSPORT || "mock";
};

/** Wi-Fi robot only: play a short body emotion. Ignored when stopped/offline. */
export function robotEmotion(name: WifiAction) {
  const current = getTransport();
  if (!(current instanceof WifiRobotTransport)) return;
  if (isLocked() || !current.isConnected()) return;
  current.act(name);
}
export type { WifiAction };
/** Bluetooth: call from a button tap. */
export async function pairRobot() {
  const current: RobotTransport = getTransport();
  if (!current.pair) return;
  await current.pair();
}
export function isLocked() {
  try {
    return localStorage.getItem("robot-estop") === "true";
  } catch {
    return true;
  }
}
export function emergencyStop() {
  busyUntil = 0;
  try {
    localStorage.setItem("robot-estop", "true");
  } catch {
    // Storage failure must never prevent the transport stop.
  } finally {
    transport?.emergencyStop();
    dispatchEvent(new Event("robot-lock"));
  }
  void audit({ action: "stop", speed: 0, duration_ms: 0 }, "stopped", null);
}
async function audit(command: unknown, status: string, reason: string | null) {
  try {
    if (!process.env.NEXT_PUBLIC_SUPABASE_URL) {
      const rows = JSON.parse(localStorage.getItem("robot-audit") || "[]");
      localStorage.setItem(
        "robot-audit",
        JSON.stringify(
          [{ command, status, reason, at: Date.now() }, ...rows].slice(0, 200),
        ),
      );
      return;
    }
    const response = await fetch("/api/data", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        table: "robot_commands",
        data: { command, status, reason },
      }),
    });
    if (!response.ok) throw Error("auditFailed");
  } catch {
    dispatchEvent(new CustomEvent("robot-error", { detail: "auditFailed" }));
  }
}
export function sendMovement(input: unknown) {
  getTransport();
  if (!limitsReady && (input as { action?: string })?.action !== "stop") {
    void audit(input, "rejected", "mqttSetup");
    throw Error("mqttSetup");
  }
  const result = validator.validate(input, isLocked(), limits);
  if (!result.ok) {
    void audit(input, "rejected", result.reason);
    throw Error(result.reason);
  }
  if (result.command.action === "stop") {
    getTransport().emergencyStop();
    busyUntil = 0;
    void audit(input, "stopped", null);
    return;
  }
  if (Date.now() < busyUntil) {
    void audit(input, "rejected", "queueFull");
    throw Error("queueFull");
  }
  try {
    getTransport().send(result.command);
    busyUntil = Date.now() + result.command.duration_ms;
    void audit(result.command, "accepted", null);
    void audit(result.command, "executed", null);
  } catch (e) {
    void audit(result.command, "rejected", "offline");
    throw e;
  }
}
export type { Move };
