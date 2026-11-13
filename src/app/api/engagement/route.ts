import { NextResponse } from "next/server";
import { engagementSummary } from "@/lib/engagement";
import { isFounder, jsonError, requireFounder } from "@/lib/http";
import { listIntros, listPipeline } from "@/lib/portal";

export async function GET() {
  try {
    const founder = await requireFounder();
    if (!isFounder(founder)) return founder;
    const [intros, pipeline] = await Promise.all([listIntros(founder), listPipeline(founder)]);
    return NextResponse.json({ ok: true, intros, pipeline, summary: engagementSummary(intros) });
  } catch (error) {
    return jsonError(error);
  }
}
