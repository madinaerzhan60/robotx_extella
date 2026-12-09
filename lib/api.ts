import "server-only";
import { createClient } from "@/lib/supabase/server";
/** True when Supabase is not configured: AI still works, nothing is saved to the database. */
export function isDemo() {
  return (
    !process.env.NEXT_PUBLIC_SUPABASE_URL ||
    !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  );
}
export function sameOrigin(request: Request) {
  if (request.method !== "GET") {
    const origin = request.headers.get("origin");
    const host = request.headers.get("host");
    const protocol =
      request.headers.get("x-forwarded-proto") ||
      new URL(request.url).protocol.replace(":", "");
    let same = false;
    try {
      const parsed = new URL(origin || "");
      same = parsed.host === host && parsed.protocol === protocol + ":";
    } catch {}
    if (!same) throw new Response("Forbidden", { status: 403 });
  }
}
export async function authorized(request: Request) {
  sameOrigin(request);
  if (
    !process.env.NEXT_PUBLIC_SUPABASE_URL ||
    !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  )
    throw new Response("Account setup required", { status: 503 });
  const db = await createClient();
  const { data, error } = await db.auth.getUser();
  if (error || !data.user)
    throw new Response("Sign in required", { status: 401 });
  return { db, user: data.user };
}
export function failure(error: unknown) {
  if (error instanceof Response) return error;
  const detail =
    error instanceof Error
      ? error.message
      : error && typeof error === "object" && "message" in error
        ? `${String((error as { code?: unknown }).code ?? "")} ${String(error.message)}`.trim()
        : "Request failed";
  console.error(detail);
  return Response.json({ error: "requestFailed" }, { status: 500 });
}
export async function body(request: Request, max = 32768) {
  const text = await request.text();
  if (Buffer.byteLength(text) > max)
    throw new Response("Request too large", { status: 413 });
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new Response("Invalid JSON", { status: 400 });
  }
}
