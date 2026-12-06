import { z } from "zod";
import { authorized, body, failure, isDemo, sameOrigin } from "@/lib/api";
import { chatJson, summarize } from "@/lib/ai/llm";
import { parseResponse } from "@/lib/ai/schemas";
import { systemPrompt } from "@/lib/ai/prompt";
import { executeActions } from "@/lib/ai/actions";
import {
  FETCH_LIMIT,
  MEMORY_LIMIT,
  PomodoroInput,
  QuizInput,
  dropDuplicateMemories,
  planHistory,
  type HistoryInput,
  type Language,
  type PromptContext,
} from "@/lib/ai/context";

const Turn = z.object({
  role: z.enum(["user", "assistant"]),
  content: z.string().max(3000),
});
const Input = z.object({
  text: z.string().trim().min(1).max(3000),
  language: z.enum(["kk", "ru", "en"]),
  conversationId: z.string().uuid().optional(),
  // Pomodoro lives in the browser (localStorage), so the client always reports it.
  pomodoro: PomodoroInput.optional().default(null),
  // The quiz question this message answers (the phone keeps the quiz).
  quiz: QuizInput.nullable().optional(),
  // Demo mode only: the phone's local data, since there is no database.
  local: z
    .object({
      profile: z
        .object({
          display_name: z.string().max(100),
          robot_name: z.string().max(100),
          language: z.string().max(5).optional(),
        })
        .optional(),
      tasks: z
        .array(
          z.object({
            title: z.string().max(200),
            due_at: z.string().max(40).nullable(),
            remind_at: z.string().max(40).nullable().optional(),
            priority: z.string().max(10).optional(),
          }),
        )
        .max(50)
        .default([]),
      memories: z.array(z.string().max(300)).max(MEMORY_LIMIT).default([]),
      history: z
        .object({
          total: z.number().int().min(0),
          offset: z.number().int().min(0),
          messages: z.array(Turn).max(FETCH_LIMIT),
          summary: z.string().max(2000).nullable(),
          summaryUpto: z.number().int().min(0),
        })
        .optional(),
    })
    .optional(),
});
type Input = z.infer<typeof Input>;

/** The language from settings; falls back to what was heard. */
function settingsLanguage(
  value: string | null | undefined,
  fallback: Language,
) {
  return value === "kk" || value === "ru" || value === "en" ? value : fallback;
}

// Emotions the messages table accepts (0001_init.sql); others are stored as null.
const storedEmotions = new Set([
  "happy",
  "sleepy",
  "listening",
  "thinking",
  "speaking",
  "focus",
]);
const emptyHistory: HistoryInput = {
  total: 0,
  offset: 0,
  messages: [],
  summary: null,
  summaryUpto: 0,
};

async function parseInput(request: Request) {
  const input = Input.safeParse(await body(request, 262144));
  if (!input.success)
    throw Response.json({ error: "invalidInput" }, { status: 400 });
  return input.data;
}

/** One turn: refresh the summary if needed, ask the model, validate. Shared by both modes. */
async function answer(
  input: Input,
  context: Omit<PromptContext, "summary">,
  history: HistoryInput,
) {
  const plan = planHistory(history);
  let summary = plan.summary;
  let summaryUpto = plan.nextUpto;
  let summaryChanged = false;
  if (plan.toSummarize.length) {
    try {
      summary = await summarize(plan.summary, plan.toSummarize);
      summaryChanged = true;
    } catch (error) {
      // Keep the old summary and retry next turn; the reply still goes out.
      console.error(
        `summary failed: ${error instanceof Error ? error.message : "unknown"}`,
      );
      summaryUpto = history.summaryUpto;
    }
  }
  const parsed = parseResponse(
    await chatJson([
      {
        role: "system",
        content: systemPrompt({
          ...context,
          summary,
          spokenLanguage: input.language,
          quiz: input.quiz ?? null,
        }),
      },
      ...plan.verbatim,
      { role: "user", content: input.text },
    ]),
  );
  parsed.actions = dropDuplicateMemories(parsed.actions, context.memories);
  return { parsed, summary, summaryUpto, summaryChanged };
}

/** No Supabase yet: the phone sends its local data and saves the result itself. */
async function demo(request: Request) {
  sameOrigin(request);
  const input = await parseInput(request);
  const local = input.local;
  const { parsed, summary, summaryUpto } = await answer(
    input,
    {
      userName: local?.profile?.display_name || "",
      robotName: local?.profile?.robot_name || "",
      language: settingsLanguage(local?.profile?.language, input.language),
      now: new Date(),
      tasks: local?.tasks || [],
      pomodoro: input.pomodoro,
      memories: local?.memories || [],
    },
    local?.history || emptyHistory,
  );
  // Demo: the phone runs every action and saves tasks/memories locally.
  const results = parsed.actions.map((action) => ({
    type: action.type,
    status: "pending",
    action,
  }));
  return Response.json({
    ...parsed,
    results,
    conversationId: input.conversationId || crypto.randomUUID(),
    summary,
    summaryUpto,
  });
}

export async function POST(request: Request) {
  try {
    if (isDemo()) return await demo(request);
    const { db, user } = await authorized(request);
    const input = await parseInput(request);

    // Reuse the client's conversation if it is ours; otherwise start a new one.
    let id: string | undefined;
    if (input.conversationId) {
      const own = await db
        .from("conversations")
        .select("id")
        .eq("id", input.conversationId)
        .eq("user_id", user.id)
        .maybeSingle();
      if (own.error) throw own.error;
      id = own.data?.id;
    }
    if (!id) {
      const created = await db
        .from("conversations")
        .insert({ user_id: user.id, title: input.text.slice(0, 80) })
        .select("id")
        .single();
      if (created.error) throw created.error;
      id = created.data.id;
    }

    const [profile, count, memories, tasks, cached] = await Promise.all([
      db
        .from("profiles")
        .select("display_name,robot_name,language")
        .eq("id", user.id)
        .maybeSingle(),
      db
        .from("messages")
        .select("id", { count: "exact", head: true })
        .eq("conversation_id", id)
        .eq("user_id", user.id),
      db
        .from("memories")
        .select("content")
        .eq("user_id", user.id)
        .order("created_at", { ascending: false })
        .limit(MEMORY_LIMIT),
      db
        .from("tasks")
        .select("title,due_at,remind_at,priority")
        .eq("user_id", user.id)
        .eq("status", "todo")
        .limit(50),
      // Needs 0002_conversation_summary.sql; without it we just skip the cache.
      db
        .from("conversations")
        .select("summary,summary_upto")
        .eq("id", id)
        .maybeSingle(),
    ]);
    for (const result of [profile, count, memories, tasks])
      if (result.error) throw result.error;
    const canCache = !cached.error;

    const total = count.count || 0;
    const offset = Math.max(0, total - FETCH_LIMIT);
    let messages: { role: string; content: string }[] = [];
    if (total) {
      const loaded = await db
        .from("messages")
        .select("role,content")
        .eq("conversation_id", id)
        .eq("user_id", user.id)
        .order("created_at", { ascending: true })
        // Same timestamp (older rows): the user's message came first.
        .order("role", { ascending: false })
        .range(offset, total - 1);
      if (loaded.error) throw loaded.error;
      messages = loaded.data;
    }

    const memoryList = (memories.data || []).map((m) => m.content);
    const { parsed, summary, summaryUpto, summaryChanged } = await answer(
      input,
      {
        userName: profile.data?.display_name || "",
        robotName: profile.data?.robot_name || "",
        language: settingsLanguage(profile.data?.language, input.language),
        now: new Date(),
        tasks: tasks.data || [],
        pomodoro: input.pomodoro,
        memories: memoryList,
      },
      {
        total,
        offset,
        messages: messages.map((m) => ({
          role: m.role === "assistant" ? "assistant" : "user",
          content: m.content,
        })),
        summary: canCache ? cached.data?.summary || null : null,
        summaryUpto: canCache ? cached.data?.summary_upto || 0 : 0,
      },
    );

    const now = Date.now();
    const saved = await db.from("messages").insert([
      {
        user_id: user.id,
        conversation_id: id,
        role: "user",
        content: input.text,
        language: input.language,
        created_at: new Date(now).toISOString(),
      },
      {
        user_id: user.id,
        conversation_id: id,
        role: "assistant",
        content: parsed.reply,
        language: parsed.language,
        emotion: storedEmotions.has(parsed.emotion) ? parsed.emotion : null,
        created_at: new Date(now + 1).toISOString(),
      },
    ]);
    if (saved.error) throw saved.error;
    if (canCache && summaryChanged) {
      const updated = await db
        .from("conversations")
        .update({ summary, summary_upto: summaryUpto })
        .eq("id", id)
        .eq("user_id", user.id);
      if (updated.error) console.error("summary not saved");
    }
    const results = await executeActions(db, user.id, parsed.actions);
    return Response.json({ ...parsed, results, conversationId: id });
  } catch (e) {
    return failure(e);
  }
}
