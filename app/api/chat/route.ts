import { z } from "zod";
import { authorized, body, failure, isDemo, sameOrigin } from "@/lib/api";
import { chatJson } from "@/lib/ai/llm";
import { parseResponse } from "@/lib/ai/schemas";
import { persona } from "@/lib/ai/prompt";
import { executeActions } from "@/lib/ai/actions";
const Input = z.object({
  text: z.string().trim().min(1).max(3000),
  language: z.enum(["kk", "ru", "en"]),
  conversationId: z.string().uuid().optional(),
  history: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string().max(1200),
      }),
    )
    .max(12)
    .optional(),
  localTasks: z
    .array(
      z.object({ title: z.string().max(200), due_at: z.string().nullable() }),
    )
    .max(30)
    .optional(),
});

/** No Supabase yet: talk to the AI without saving anything. */
async function demo(request: Request) {
  sameOrigin(request);
  const input = Input.safeParse(await body(request));
  if (!input.success)
    return Response.json({ error: "invalidInput" }, { status: 400 });
  const context = JSON.stringify({
    language: input.data.language,
    now: new Date().toLocaleString("sv-SE", { timeZone: "Asia/Almaty" }),
    timezone: "Asia/Almaty",
    tasks: input.data.localTasks || [],
  });
  const parsed = parseResponse(
    await chatJson([
      { role: "system", content: persona + "\nContext: " + context },
      ...(input.data.history || []),
      { role: "user", content: input.data.text },
    ]),
  );
  // Demo: the phone runs every action and saves tasks/memories locally.
  const results = parsed.actions.map((action) => ({
    type: action.type,
    status: "pending",
    action,
  }));
  return Response.json({ ...parsed, results });
}

export async function POST(request: Request) {
  try {
    if (isDemo()) return await demo(request);
    const { db, user } = await authorized(request);
    const input = z
      .object({
        text: z.string().trim().min(1).max(3000),
        language: z.enum(["kk", "ru", "en"]),
        conversationId: z.string().uuid().optional(),
      })
      .safeParse(await body(request));
    if (!input.success)
      return Response.json({ error: "invalidInput" }, { status: 400 });
    let id = input.data.conversationId;
    if (id) {
      const own = await db
        .from("conversations")
        .select("id")
        .eq("id", id)
        .eq("user_id", user.id)
        .single();
      if (own.error)
        throw new Response("Conversation not found", { status: 404 });
    } else {
      const created = await db
        .from("conversations")
        .insert({ user_id: user.id, title: input.data.text.slice(0, 80) })
        .select("id")
        .single();
      if (created.error) throw created.error;
      id = created.data.id;
    }
    const [history, memories, tasks] = await Promise.all([
      db
        .from("messages")
        .select("role,content")
        .eq("conversation_id", id)
        .eq("user_id", user.id)
        .order("created_at", { ascending: false })
        .limit(6), // short history = fewer tokens = Groq daily limit lasts longer
      db.from("memories").select("content").eq("user_id", user.id).limit(20),
      db
        .from("tasks")
        .select("title,due_at,remind_at")
        .eq("user_id", user.id)
        .eq("status", "todo")
        .limit(50),
    ]);
    for (const result of [history, memories, tasks])
      if (result.error) throw result.error;
    const context = JSON.stringify({
      language: input.data.language,
      now: new Date().toLocaleString("sv-SE", { timeZone: "Asia/Almaty" }),
      timezone: "Asia/Almaty",
      memories: memories.data,
      tasks: tasks.data,
    });
    const raw = await chatJson([
      { role: "system", content: persona + "\nContext: " + context },
      ...(history.data || []).reverse().map((m) => ({
        role: (m.role === "assistant" ? "assistant" : "user") as
          "assistant" | "user",
        content: m.content,
      })),
      { role: "user", content: input.data.text },
    ]);
    const parsed = parseResponse(raw);
    const saved = await db.from("messages").insert([
      {
        user_id: user.id,
        conversation_id: id,
        role: "user",
        content: input.data.text,
        language: input.data.language,
      },
      {
        user_id: user.id,
        conversation_id: id,
        role: "assistant",
        content: parsed.reply,
        language: parsed.language,
        emotion: parsed.emotion,
      },
    ]);
    if (saved.error) throw saved.error;
    const results = await executeActions(db, user.id, parsed.actions);
    return Response.json({ ...parsed, results, conversationId: id });
  } catch (e) {
    return failure(e);
  }
}
