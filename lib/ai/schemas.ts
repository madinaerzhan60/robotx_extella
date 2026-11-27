import { z } from "zod";
import { MoveCommand } from "@/lib/robot/types";
import { emotions } from "@/components/face/emotions";
export const actions = z
  .array(
    z.discriminatedUnion("type", [
      z.object({
        type: z.literal("create_task"),
        title: z.string().min(1).max(200),
        due_at: z.string().datetime().nullable(),
        priority: z.enum(["low", "medium", "high"]).default("medium"),
      }),
      z.object({
        type: z.literal("create_reminder"),
        title: z.string().min(1).max(200),
        remind_at: z.string().datetime(),
      }),
      z.object({
        type: z.literal("save_memory"),
        content: z.string().min(1).max(300),
      }),
      z.object({
        type: z.literal("start_pomodoro"),
        minutes: z.number().int().min(5).max(60),
      }),
      z.object({ type: z.literal("move"), command: MoveCommand }),
    ]),
  )
  .max(3);
export const AiResponse = z.object({
  reply: z.string().min(1).max(600),
  language: z.enum(["kk", "ru", "en"]),
  // Unknown emotions from the model fall back to "happy" instead of failing the reply.
  emotion: z.enum(emotions).catch("happy"),
  actions,
});
export function parseResponse(input: unknown) {
  const envelope = AiResponse.omit({ actions: true }).parse(input);
  const parsed = actions.safeParse((input as Record<string, unknown>).actions);
  return {
    ...envelope,
    actions: parsed.success ? parsed.data : [],
    invalidActions: !parsed.success,
  };
}
