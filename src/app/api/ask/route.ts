import { NextResponse } from "next/server";
import { isFounder, jsonError, requireFounder } from "@/lib/http";
import { askFounder, rateAnswer } from "@/lib/portal";

export async function POST(request: Request) {
  try {
    const founder = await requireFounder();
    if (!isFounder(founder)) return founder;
    const body = (await request.json().catch(() => null)) as { text?: string; id?: string; ref?: string; rating?: "up" | "down" } | null;
    if (body?.rating && body.id && body.ref) {
      return NextResponse.json({ ok: true, data: await rateAnswer(founder, { ref: body.ref, id: body.id, rating: body.rating }) });
    }
    return NextResponse.json({ ok: true, data: await askFounder(founder, body?.text ?? "") });
  } catch (error) {
    return jsonError(error);
  }
}
