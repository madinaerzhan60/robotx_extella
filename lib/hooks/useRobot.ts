"use client";
import { useEffect, useState } from "react";
import { getTransport } from "@/lib/robot";
import type { RobotStatus } from "@/lib/robot/types";
export function useRobot() {
  const [status, setStatus] = useState<RobotStatus>({
    connected: false,
    state: "offline",
    x: 0,
    y: 0,
    angle: 0,
  });
  useEffect(() => {
    const transport = getTransport();
    const off = transport.onStatus(setStatus);
    try {
      transport.connect();
    } catch {}
    return off;
  }, []);
  return status;
}
