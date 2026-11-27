"use client";
import { useEffect, useState } from "react";
import {
  Bot,
  ArrowUp,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  Square,
} from "lucide-react";
import {
  getTransport,
  sendMovement,
  emergencyStop,
  pairRobot,
  robotTransportKind,
} from "@/lib/robot";
import type { RobotStatus, Move } from "@/lib/robot/types";
import { useI18n } from "@/lib/i18n/provider";
export function VirtualRobot() {
  const { t } = useI18n();
  const [status, setStatus] = useState<RobotStatus>({
    connected: false,
    state: "offline",
    x: 0,
    y: 0,
    angle: 0,
  });
  const [error, setError] = useState("");
  useEffect(() => {
    const transport = getTransport();
    const unsubscribe = transport.onStatus(setStatus);
    try {
      transport.connect();
    } catch (e) {
      const reason = e instanceof Error ? e.message : "mqttSetup";
      queueMicrotask(() => setError(reason));
    }
    return unsubscribe;
  }, []);
  function move(action: Move["action"]) {
    try {
      setError("");
      sendMovement({ action, speed: 30, duration_ms: 750 });
    } catch (e) {
      setError(e instanceof Error ? e.message : "requestFailed");
    }
  }
  return (
    <section className="robot-controls">
      <h2>{t.robotControl}</h2>
      <p>
        {process.env.NEXT_PUBLIC_ROBOT_TRANSPORT === "mqtt" ||
        process.env.NEXT_PUBLIC_ROBOT_TRANSPORT === "ble"
          ? status.connected
            ? t.connected
            : t.offline
          : t.mock}
        {status.battery !== undefined ? ` · ${status.battery}%` : ""}
      </p>
      <div className="virtual-arena">
        <Bot
          size={32}
          strokeWidth={1.75}
          style={{
            transform: `translate(${Math.max(-110, Math.min(110, status.x))}px,${Math.max(-70, Math.min(70, status.y))}px) rotate(${status.angle}deg)`,
          }}
        />
      </div>
      {robotTransportKind() === "ble" && !status.connected && (
        <button
          type="button"
          className="primary"
          onClick={() =>
            pairRobot()
              .then(() => setError(""))
              .catch((e) =>
                setError(
                  e instanceof Error && e.name === "NotFoundError"
                    ? ""
                    : e instanceof Error && e.message === "bleUnsupported"
                      ? "bleUnsupported"
                      : "bleFailed",
                ),
              )
          }
        >
          {t.connectRobot}
        </button>
      )}
      <div className="movement-buttons">
        {(
          [
            { action: "forward", Icon: ArrowUp, label: t.forward },
            { action: "backward", Icon: ArrowDown, label: t.backward },
            { action: "left", Icon: ArrowLeft, label: t.left },
            { action: "right", Icon: ArrowRight, label: t.right },
          ] as const
        ).map(({ action, Icon, label }) => (
          <button
            type="button"
            className="secondary"
            key={action}
            aria-label={label}
            onClick={() => move(action)}
          >
            <Icon size={20} />
          </button>
        ))}
        <button
          type="button"
          className="stop"
          onClick={() => emergencyStop()}
          aria-label={t.emergency}
        >
          <Square size={20} />
        </button>
        <button
          type="button"
          className="secondary"
          onClick={() => {
            localStorage.setItem("robot-estop", "false");
            dispatchEvent(new Event("robot-lock"));
          }}
        >
          {t.unlock}
        </button>
      </div>
      {error && (
        <p role="alert">{t[error as keyof typeof t] || t.requestFailed}</p>
      )}
    </section>
  );
}
