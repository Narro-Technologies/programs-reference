import { NextResponse } from "next/server";
import { isFounder, jsonError, requireFounder } from "@/lib/http";
import { getIntro } from "@/lib/portal";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const founder = await requireFounder();
    if (!isFounder(founder)) return founder;
    const { id } = await context.params;
    return NextResponse.json({ ok: true, data: await getIntro(founder, id) });
  } catch (error) {
    return jsonError(error);
  }
}
