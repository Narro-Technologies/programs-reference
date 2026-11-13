import { NextResponse } from "next/server";
import { isFounder, jsonError, requireFounder } from "@/lib/http";
import { getInvestor } from "@/lib/portal";
import { dataMode } from "@/lib/store";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const founder = await requireFounder();
    if (!isFounder(founder)) return founder;
    const { id } = await context.params;
    const investor = await getInvestor(founder, id);
    return NextResponse.json({ ok: true, mode: dataMode(), data: investor });
  } catch (error) {
    return jsonError(error);
  }
}
