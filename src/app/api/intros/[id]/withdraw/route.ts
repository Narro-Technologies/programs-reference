import { NextResponse } from "next/server";
import { isFounder, jsonError, requireFounder } from "@/lib/http";
import { withdrawIntro } from "@/lib/portal";

export async function POST(_request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const founder = await requireFounder();
    if (!isFounder(founder)) return founder;
    const { id } = await context.params;
    const intro = await withdrawIntro(founder, id);
    return NextResponse.json({ ok: true, data: intro });
  } catch (error) {
    return jsonError(error);
  }
}
