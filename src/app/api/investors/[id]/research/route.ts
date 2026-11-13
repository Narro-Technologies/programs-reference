import { NextResponse } from "next/server";
import { readInvestorResearch } from "@/lib/investor-research";
import { isFounder, jsonError, requireFounder } from "@/lib/http";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const founder = await requireFounder();
    if (!isFounder(founder)) return founder;
    const { id } = await context.params;
    const url = new URL(request.url);
    const part = url.searchParams.get("part") || "reads";
    const cursor = url.searchParams.get("cursor") ?? undefined;
    return NextResponse.json({ ok: true, data: await readInvestorResearch(founder, id, part, cursor) });
  } catch (error) {
    return jsonError(error);
  }
}
