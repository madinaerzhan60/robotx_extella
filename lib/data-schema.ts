import { z } from "zod";
export const taskSchema = z.object({
  title: z.string().trim().min(1).max(200),
  description: z.string().max(2000).nullable().default(null),
  due_at: z.string().datetime({ offset: true }).nullable().default(null),
  remind_at: z.string().datetime({ offset: true }).nullable().default(null),
  priority: z.enum(["low", "medium", "high"]).default("medium"),
  status: z.enum(["todo", "done"]).default("todo"),
  source: z.enum(["manual", "ai"]).default("manual"),
});
export const profileSchema = z.object({
  display_name: z.string().max(100),
  robot_name: z.string().min(1).max(50),
  language: z.enum(["kk", "ru", "en"]),
  voice_enabled: z.boolean(),
  text_size: z.enum(["normal", "large"]),
  high_contrast: z.boolean(),
  reduced_motion: z.boolean(),
});
export const memorySchema = z.object({
  content: z.string().trim().min(1).max(300),
  category: z.string().max(100).nullable().default(null),
});
export const sessionSchema = z.object({
  started_at: z.string().datetime({ offset: true }),
  ended_at: z.string().datetime({ offset: true }).nullable(),
  duration_minutes: z.number().int().min(1).max(120),
  type: z.enum(["work", "break"]),
  completed: z.boolean(),
});
export const commandLogSchema = z.object({
  command: z.record(z.string(), z.unknown()),
  status: z.enum(["accepted", "rejected", "executed", "stopped"]),
  reason: z.string().nullable(),
});
export const mutationSchema = z.discriminatedUnion("table", [
  z.object({
    table: z.literal("tasks"),
    id: z.string().uuid().optional(),
    data: taskSchema,
  }),
  z.object({
    table: z.literal("memories"),
    id: z.string().uuid().optional(),
    data: memorySchema,
  }),
  z.object({ table: z.literal("profiles"), data: profileSchema }),
  z.object({
    table: z.literal("pomodoro_sessions"),
    id: z.string().uuid().optional(),
    data: sessionSchema,
  }),
  z.object({ table: z.literal("robot_commands"), data: commandLogSchema }),
]);
