import { z } from "zod";
export const MoveCommand = z.object({
  action: z.enum([
    "forward",
    "backward",
    "left",
    "right",
    "spin_left",
    "spin_right",
    "stop",
  ]),
  speed: z.number().int().min(0).max(60),
  duration_ms: z.number().int().min(0).max(3000),
});
export type Move = z.infer<typeof MoveCommand>;
export type RobotStatus = {
  connected: boolean;
  battery?: number;
  state: string;
  x: number;
  y: number;
  angle: number;
};
export interface RobotTransport {
  connect(): void;
  /** Bluetooth only: opens the device picker (must run from a tap). */
  pair?(): Promise<void>;
  send(command: Move): void;
  emergencyStop(): void;
  onStatus(callback: (status: RobotStatus) => void): () => void;
  isConnected(): boolean;
  disconnect(): void;
}
