import type { Move, RobotStatus, RobotTransport } from "./types";
export class MockRobotTransport implements RobotTransport {
  private status: RobotStatus = {
    connected: false,
    state: "idle",
    x: 0,
    y: 0,
    angle: 0,
  };
  private callbacks = new Set<(status: RobotStatus) => void>();
  private timer: ReturnType<typeof setInterval> | undefined;
  connect() {
    this.status.connected = true;
    this.emit();
  }
  isConnected() {
    return this.status.connected;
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
  send(cmd: Move) {
    this.emergencyStop();
    if (cmd.action === "stop") return;
    this.status.state = cmd.action;
    const until = Date.now() + cmd.duration_ms;
    this.timer = setInterval(() => {
      if (Date.now() >= until) {
        this.emergencyStop();
        return;
      }
      const step = (cmd.speed / 100) * 2;
      if (cmd.action === "forward" || cmd.action === "backward") {
        const direction = cmd.action === "forward" ? 1 : -1;
        this.status.x +=
          Math.sin((this.status.angle * Math.PI) / 180) * step * direction;
        this.status.y -=
          Math.cos((this.status.angle * Math.PI) / 180) * step * direction;
      } else
        this.status.angle += (cmd.action.includes("left") ? -1 : 1) * step * 8;
      this.emit();
    }, 50);
    this.emit();
  }
  emergencyStop() {
    clearInterval(this.timer);
    this.status.state = "idle";
    this.emit();
  }
  disconnect() {
    this.emergencyStop();
    this.status.connected = false;
    this.emit();
  }
}
