import type { Move, RobotStatus, RobotTransport } from "./types";

/**
 * Wi-Fi link to the ESP32 (firmware AIQomek_robot.ino).
 * The ESP32 and this phone are on the same hotspot (iPhone: 172.20.10.x).
 * The site is https and the robot is http: Chrome allows this for local-network
 * addresses when fetch() has `targetAddressSpace: "local"` and the user taps
 * "Allow" once in the local-network permission prompt.
 */

/** Short body "emotions" built into the firmware (/act?n=...). */
export type WifiAction =
  | "nod"
  | "happy"
  | "wiggle"
  | "approach"
  | "retreat"
  | "shy"
  | "dance";

const HOST_KEY = "robot-wifi-host";
const DEFAULT_HOST = "172.20.10.5"; // iPhone hotspot hands out 172.20.10.x

export function getWifiHost() {
  try {
    return localStorage.getItem(HOST_KEY) || DEFAULT_HOST;
  } catch {
    return DEFAULT_HOST;
  }
}

export function setWifiHost(host: string) {
  const clean = host
    .trim()
    .replace(/^https?:\/\//, "")
    .replace(/\/+$/, "");
  try {
    localStorage.setItem(HOST_KEY, clean || DEFAULT_HOST);
  } catch {
    /* in-memory default is fine */
  }
}

async function request(
  path: string,
  timeoutMs = 1500,
): Promise<Record<string, unknown> | null> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const response = await fetch(`http://${getWifiHost()}${path}`, {
      cache: "no-store",
      signal: ctrl.signal,
      // Marks the request as local-network: exempt from mixed-content blocking.
      targetAddressSpace: "local",
    } as RequestInit);
    return (await response.json()) as Record<string, unknown>;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function toPath(cmd: Move) {
  const s = Math.round(cmd.speed);
  switch (cmd.action) {
    case "forward":
      return `/cmd?d=f&s=${s}`;
    case "backward":
      return `/cmd?d=b&s=${s}`;
    case "spin_left":
      return `/cmd?d=l&s=${s}`;
    case "spin_right":
      return `/cmd?d=r&s=${s}`;
    case "left": // gentle arc: right wheel faster
      return `/drive?l=${Math.round(s * 0.3)}&r=${s}`;
    case "right":
      return `/drive?l=${s}&r=${Math.round(s * 0.3)}`;
    default:
      return "/stop";
  }
}

export class WifiRobotTransport implements RobotTransport {
  private status: RobotStatus = {
    connected: false,
    state: "offline",
    x: 0,
    y: 0,
    angle: 0,
  };
  private callbacks = new Set<(status: RobotStatus) => void>();
  private poll: ReturnType<typeof setInterval> | undefined;
  private repeat: ReturnType<typeof setInterval> | undefined;
  private end: ReturnType<typeof setTimeout> | undefined;

  connect() {
    if (this.poll) return;
    void this.check();
    this.poll = setInterval(() => void this.check(), 3000);
  }

  /** Called from the "connect robot" tap: ask for the IP, then test it. */
  async pair() {
    const host = window.prompt(
      "IP робота (виден в мониторе порта), например 172.20.10.5",
      getWifiHost(),
    );
    if (host === null) return;
    setWifiHost(host);
    if (!(await this.check())) throw Error("wifiFailed");
  }

  private async check() {
    const reply = await request("/status");
    const connected = reply?.ok === true;
    const changed = connected !== this.status.connected;
    this.status.connected = connected;
    if (!connected) this.status.state = "offline";
    else if (this.status.state === "offline") this.status.state = "idle";
    if (changed) this.emit();
    return connected;
  }

  private stopLoops() {
    clearInterval(this.repeat);
    clearTimeout(this.end);
    this.repeat = undefined;
    this.end = undefined;
  }

  send(cmd: Move) {
    this.stopLoops();
    if (cmd.action === "stop") {
      this.emergencyStop();
      return;
    }
    const path = toPath(cmd);
    const fire = () => void request(path, 800);
    fire();
    // The firmware stops by itself after 1 s of silence, so keep repeating.
    this.repeat = setInterval(fire, 300);
    this.end = setTimeout(() => this.emergencyStop(), cmd.duration_ms);
    this.status.state = cmd.action;
    this.emit();
  }

  /** Play a built-in body emotion (nod, happy spin, wiggle, ...). */
  act(name: WifiAction) {
    this.stopLoops();
    void request(`/act?n=${name}`);
  }

  emergencyStop() {
    this.stopLoops();
    void request("/stop");
    if (this.status.connected) this.status.state = "idle";
    this.emit();
  }

  onStatus(cb: (status: RobotStatus) => void) {
    this.callbacks.add(cb);
    cb({ ...this.status });
    return () => {
      this.callbacks.delete(cb);
    };
  }

  private emit() {
    this.callbacks.forEach((cb) => cb({ ...this.status }));
  }

  isConnected() {
    return this.status.connected;
  }

  disconnect() {
    this.emergencyStop();
    clearInterval(this.poll);
    this.poll = undefined;
    this.status.connected = false;
    this.status.state = "offline";
    this.emit();
  }
}
