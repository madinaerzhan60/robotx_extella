/// <reference types="web-bluetooth" />
import type { Move, RobotStatus, RobotTransport } from "./types";

/**
 * Bluetooth Low Energy link phone → ESP32 (Chrome on Android, works on https/Vercel).
 * Uses the standard "Nordic UART" service so you can also test with the nRF Connect app.
 *
 * Short text protocol (fits in one 20-byte BLE packet), one command per write:
 *   F,30,750   forward,  speed 0-60, duration ms 0-3000
 *   B / L / R / SL / SR   backward / left / right / spin_left / spin_right
 *   X          emergency stop (latches motors off)
 *   H          heartbeat, every 500 ms (firmware stops motors after 2 s without it)
 * ESP32 → phone notifications:  S:idle:80   (state, optional battery %)
 * See docs/esp32-protocol.md and firmware/study_buddy_ble/.
 */
export const BLE_SERVICE = "6e400001-b5a3-f393-e0a9-e50e24dcca9e";
export const BLE_RX = "6e400002-b5a3-f393-e0a9-e50e24dcca9e"; // phone writes here
export const BLE_TX = "6e400003-b5a3-f393-e0a9-e50e24dcca9e"; // ESP32 notifies here
export const BLE_NAME_PREFIX = "StudyBuddy";

const codes: Record<Move["action"], string> = {
  forward: "F",
  backward: "B",
  left: "L",
  right: "R",
  spin_left: "SL",
  spin_right: "SR",
  stop: "X",
};

export function encodeMove(cmd: Move) {
  if (cmd.action === "stop") return "X";
  return `${codes[cmd.action]},${cmd.speed},${cmd.duration_ms}`;
}

export function parseStatus(text: string) {
  const [tag, state, battery] = text.trim().split(":");
  if (tag !== "S" || !state) return null;
  const level = Number(battery);
  return {
    state,
    battery:
      battery !== undefined && Number.isFinite(level) ? level : undefined,
  };
}

export class BleRobotTransport implements RobotTransport {
  private device?: BluetoothDevice;
  private rx?: BluetoothRemoteGATTCharacteristic;
  private heartbeat?: ReturnType<typeof setInterval>;
  private queue: Promise<void> = Promise.resolve();
  private busy = false;
  private encoder = new TextEncoder();
  private status: RobotStatus = {
    connected: false,
    state: "offline",
    x: 0,
    y: 0,
    angle: 0,
  };
  private callbacks = new Set<(status: RobotStatus) => void>();

  static supported() {
    return typeof navigator !== "undefined" && "bluetooth" in navigator;
  }

  private emit() {
    this.callbacks.forEach((cb) => cb({ ...this.status }));
  }

  /** Called on page load: silently reconnects to an already-paired robot if the browser allows it. */
  connect() {
    if (!BleRobotTransport.supported()) throw Error("bleUnsupported");
    if (this.rx) return;
    const bt = navigator.bluetooth as Bluetooth & {
      getDevices?: () => Promise<BluetoothDevice[]>;
    };
    void bt
      .getDevices?.()
      .then((devices) => {
        const known = devices.find((d) => d.name?.startsWith(BLE_NAME_PREFIX));
        if (known && !this.rx) return this.attach(known);
      })
      .catch(() => {});
  }

  /** Must be called from a button tap (browser rule): shows the Bluetooth device picker. */
  async pair() {
    if (!BleRobotTransport.supported()) throw Error("bleUnsupported");
    const device = await navigator.bluetooth.requestDevice({
      filters: [{ namePrefix: BLE_NAME_PREFIX }],
      optionalServices: [BLE_SERVICE],
    });
    await this.attach(device);
  }

  private async attach(device: BluetoothDevice) {
    this.device = device;
    device.addEventListener("gattserverdisconnected", this.onDisconnect);
    const server = await device.gatt!.connect();
    const service = await server.getPrimaryService(BLE_SERVICE);
    this.rx = await service.getCharacteristic(BLE_RX);
    try {
      const tx = await service.getCharacteristic(BLE_TX);
      await tx.startNotifications();
      tx.addEventListener("characteristicvaluechanged", (event) => {
        const value = (event.target as BluetoothRemoteGATTCharacteristic).value;
        if (!value) return;
        const parsed = parseStatus(new TextDecoder().decode(value));
        if (parsed) {
          this.status = { ...this.status, ...parsed };
          this.emit();
        }
      });
    } catch {
      // Status notifications are optional; commands still work.
    }
    this.status = { ...this.status, connected: true, state: "idle" };
    this.emit();
    clearInterval(this.heartbeat);
    this.heartbeat = setInterval(() => {
      if (!this.busy) void this.write("H");
    }, 500);
  }

  private onDisconnect = () => {
    clearInterval(this.heartbeat);
    this.rx = undefined;
    this.status = { ...this.status, connected: false, state: "offline" };
    this.emit();
  };

  /** BLE allows one operation at a time, so writes are queued. */
  private write(text: string) {
    const rx = this.rx;
    if (!rx) return Promise.reject(Error("offline"));
    const data = this.encoder.encode(text);
    this.queue = this.queue
      .catch(() => {})
      .then(async () => {
        this.busy = true;
        try {
          await rx.writeValueWithoutResponse(data);
        } finally {
          this.busy = false;
        }
      });
    return this.queue;
  }

  send(cmd: Move) {
    if (!this.isConnected()) throw Error("offline");
    this.status.state = cmd.action;
    this.emit();
    void this.write(encodeMove(cmd)).catch(() => this.onDisconnect());
    setTimeout(() => {
      if (this.status.state === cmd.action) {
        this.status.state = "idle";
        this.emit();
      }
    }, cmd.duration_ms);
  }

  emergencyStop() {
    if (!this.rx) return;
    // Send twice in case one packet is dropped.
    void this.write("X")
      .then(() => this.write("X"))
      .catch(() => {});
    this.status.state = "idle";
    this.emit();
  }

  onStatus(cb: (status: RobotStatus) => void) {
    this.callbacks.add(cb);
    cb({ ...this.status });
    return () => {
      this.callbacks.delete(cb);
    };
  }

  isConnected() {
    return !!this.rx && !!this.device?.gatt?.connected;
  }

  disconnect() {
    // Keep the Bluetooth link when React remounts the page; just stop motors.
    this.emergencyStop();
  }
}
