import type { z } from "zod";
import type { actions } from "./schemas";
import type { createClient } from "@/lib/supabase/server";
export async function executeActions(
  db: Awaited<ReturnType<typeof createClient>>,
  userId: string,
  list: z.infer<typeof actions>,
) {
  const results = [];
  for (const action of list) {
    try {
      let error;
      if (action.type === "create_task")
        ({ error } = await db.from("tasks").insert({
          user_id: userId,
          title: action.title,
          due_at: action.due_at,
          priority: action.priority,
          source: "ai",
        }));
      else if (action.type === "create_reminder")
        ({ error } = await db.from("tasks").insert({
          user_id: userId,
          title: action.title,
          remind_at: action.remind_at,
          source: "ai",
        }));
      else if (action.type === "save_memory")
        ({ error } = await db
          .from("memories")
          .insert({ user_id: userId, content: action.content }));
      else {
        results.push({ type: action.type, status: "pending", action });
        continue;
      }
      if (error) throw error;
      results.push({ type: action.type, status: "completed" });
    } catch {
      results.push({ type: action.type, status: "failed" });
    }
  }
  return results;
}
