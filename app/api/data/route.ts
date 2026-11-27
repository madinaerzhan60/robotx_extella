import { authorized, body, failure } from "@/lib/api";
import { mutationSchema } from "@/lib/data-schema";
import { z } from "zod";
export async function GET(request: Request) {
  try {
    const { db, user } = await authorized(request);
    const names = [
      "profiles",
      "tasks",
      "memories",
      "conversations",
      "messages",
    ] as const;
    const results = await Promise.all(
      names.map((name) =>
        db
          .from(name)
          .select("*")
          .eq(name === "profiles" ? "id" : "user_id", user.id)
          .order("created_at", { ascending: false })
          .limit(500),
      ),
    ); // Sessions use started_at, not created_at.
    const sessions = await db
      .from("pomodoro_sessions")
      .select("*")
      .eq("user_id", user.id)
      .order("started_at", { ascending: false })
      .limit(100);
    if (sessions.error) throw sessions.error;
    const snapshot: Record<string, unknown> = {};
    results.forEach((result, i) => {
      if (result.error) throw result.error;
      snapshot[names[i]] = result.data;
    });
    snapshot.pomodoro_sessions = sessions.data;
    return Response.json(snapshot, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (e) {
    return failure(e);
  }
}
export async function POST(request: Request) {
  try {
    const { db, user } = await authorized(request);
    const parsed = mutationSchema.safeParse(await body(request));
    if (!parsed.success)
      return Response.json({ error: "invalidInput" }, { status: 400 });
    const value = parsed.data;
    const row: Record<string, unknown> = {
      ...value.data,
      ...(value.table === "profiles" ? { id: user.id } : { user_id: user.id }),
    };
    let query;
    if (value.table === "profiles")
      query = db.from(value.table).upsert(row).select().single();
    else if ("id" in value && value.id)
      query = db
        .from(value.table)
        .update(row)
        .eq("id", value.id)
        .eq("user_id", user.id)
        .select()
        .single();
    else query = db.from(value.table).insert(row).select().single();
    const { data, error } = await query;
    if (error) throw error;
    return Response.json(data);
  } catch (e) {
    return failure(e);
  }
}
export async function DELETE(request: Request) {
  try {
    const { db, user } = await authorized(request);
    const parsed = z
      .object({ table: z.enum(["tasks", "memories"]), id: z.string().uuid() })
      .safeParse(await body(request));
    if (!parsed.success)
      return Response.json({ error: "invalidInput" }, { status: 400 });
    const { error } = await db
      .from(parsed.data.table)
      .delete()
      .eq("id", parsed.data.id)
      .eq("user_id", user.id);
    if (error) throw error;
    return Response.json({ ok: true });
  } catch (e) {
    return failure(e);
  }
}
