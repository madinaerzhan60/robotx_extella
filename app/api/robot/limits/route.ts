import { authorized, failure } from "@/lib/api";
export async function GET(request: Request) {
  try {
    await authorized(request);
    const safe = (value: string | undefined, max: number) =>
      Math.max(
        0,
        Math.min(
          max,
          Number.isFinite(Number(value)) && value !== undefined
            ? Number(value)
            : max,
        ),
      );
    return Response.json({
      speed: safe(process.env.ROBOT_MAX_SPEED, 60),
      duration: safe(process.env.ROBOT_MAX_DURATION_MS, 3000),
    });
  } catch (e) {
    return failure(e);
  }
}
