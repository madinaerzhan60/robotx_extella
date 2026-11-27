import { authorized, failure, isDemo, sameOrigin } from "@/lib/api";
import { transcribe } from "@/lib/ai/llm";
export async function POST(request: Request) {
  try {
    if (isDemo()) sameOrigin(request);
    else await authorized(request);
    if (Number(request.headers.get("content-length")) > 4_000_000)
      throw new Response("Audio too large", { status: 413 });
    const form = await request.formData();
    const audio = form.get("audio");
    if (
      !(audio instanceof File) ||
      audio.size > 3_000_000 ||
      !["audio/webm", "audio/ogg", "audio/wav"].includes(
        audio.type.split(";")[0],
      )
    )
      throw new Response("Record wav, webm or ogg audio under 3 MB", {
        status: 400,
      });
    const lang = form.get("language");
    const forced =
      lang === "kk" || lang === "ru" || lang === "en" ? lang : undefined;
    return Response.json(await transcribe(audio, forced));
  } catch (e) {
    return failure(e);
  }
}
