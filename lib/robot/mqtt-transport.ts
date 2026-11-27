import mqtt, { type MqttClient } from "mqtt";
import type { Move, RobotStatus, RobotTransport } from "./types";
export class MqttRobotTransport implements RobotTransport {
  private client?: MqttClient;
  private heartbeat?: ReturnType<typeof setInterval>;
  private last = 0;
  private status: RobotStatus = {
    connected: false,
    state: "offline",
    x: 0,
    y: 0,
    angle: 0,
  };
  private callbacks = new Set<(status: RobotStatus) => void>();
  private prefix = `${process.env.NEXT_PUBLIC_MQTT_TOPIC_PREFIX || "robot"}/${process.env.NEXT_PUBLIC_ROBOT_ID || "robo-01"}`;
  private emit() {
    this.callbacks.forEach((cb) => cb({ ...this.status }));
  }
  connect() {
    if (this.client) return;
    const url = process.env.NEXT_PUBLIC_MQTT_URL;
    if (!url?.startsWith("wss://")) throw Error("mqttSetup");
    this.client = mqtt.connect(url, {
      username: process.env.NEXT_PUBLIC_MQTT_USERNAME,
      password: process.env.NEXT_PUBLIC_MQTT_PASSWORD,
      connectTimeout: 5000,
      reconnectPeriod: 2000,
      clean: true,
    });
    this.client.on("connect", () => {
      this.client?.subscribe(`${this.prefix}/status`);
    });
    this.client.on("message", (_, payload) => {
      try {
        const data = JSON.parse(payload.toString());
        if (typeof data.state !== "string") return;
        this.last = Date.now();
        this.status = {
          ...this.status,
          connected: true,
          state: data.state,
          battery: typeof data.battery === "number" ? data.battery : undefined,
        };
        this.emit();
      } catch {}
    });
    this.client.on("close", () => {
      this.status.connected = false;
      this.emit();
    });
    this.client.on("error", () => {
      this.status.connected = false;
      this.emit();
    });
    this.heartbeat = setInterval(() => {
      if (Date.now() - this.last > 2000) {
        this.status.connected = false;
        this.emit();
      }
      this.client?.publish(
        `${this.prefix}/heartbeat`,
        JSON.stringify({ at: Date.now() }),
        { qos: 0, retain: false },
      );
    }, 500);
  }
  send(cmd: Move) {
    if (!this.isConnected()) throw Error("offline");
    this.client!.publish(`${this.prefix}/cmd`, JSON.stringify(cmd), {
      qos: 0,
      retain: false,
    });
  }
  emergencyStop() {
    this.client?.publish(
      `${this.prefix}/estop`,
      JSON.stringify({ action: "stop", speed: 0, duration_ms: 0 }),
      { qos: 1, retain: false },
    );
  }
  onStatus(cb: (status: RobotStatus) => void) {
    this.callbacks.add(cb);
    cb({ ...this.status });
    return () => {
      this.callbacks.delete(cb);
    };
  }
  isConnected() {
    return !!this.client?.connected && this.status.connected;
  }
  disconnect() {
    clearInterval(this.heartbeat);
    this.emergencyStop();
    this.client?.end();
    this.client = undefined;
  }
}
