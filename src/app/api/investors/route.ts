import { NextResponse } from "next/server";
import { isFounder, jsonError, requireFounder } from "@/lib/http";
import { listInvestors } from "@/lib/portal";
import { dataMode } from "@/lib/store";
import type { InvestorFilters } from "@/lib/types";

export async function GET(request: Request) {
  try {
    const founder = await requireFounder();
    if (!isFounder(founder)) return founder;
    const url = new URL(request.url);
    const filters: InvestorFilters = {
      q: url.searchParams.get("q") ?? undefined,
      type: url.searchParams.get("type") ?? undefined,
      tier: url.searchParams.get("tier") ?? undefined,
      cheque_band: url.searchParams.get("cheque_band") ?? undefined,
      sectors: url.searchParams.get("sectors") ?? undefined,
      geography: url.searchParams.get("geography") ?? undefined,
      status: url.searchParams.get("status") ?? undefined,
      warm_intro: url.searchParams.get("warm_intro") ?? undefined,
      stages: url.searchParams.get("stages") ?? undefined,
      topic: url.searchParams.get("topic") ?? undefined,
    };
    const result = await listInvestors(founder, filters);
    return NextResponse.json({ ok: true, source: result.source, mode: dataMode(), data: result.data });
  } catch (error) {
    return jsonError(error);
  }
}
