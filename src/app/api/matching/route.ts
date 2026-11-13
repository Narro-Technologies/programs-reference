import { NextResponse } from "next/server";
import { isFounder, jsonError, requireFounder } from "@/lib/http";
import { matchingStatus, refreshMatching } from "@/lib/portal";

export async function GET() {
  try {
    const founder = await requireFounder();
    if (!isFounder(founder)) return founder;
    return NextResponse.json({ ok: true, data: await matchingStatus(founder) });
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST() {
  try {
    const founder = await requireFounder();
    if (!isFounder(founder)) return founder;
    return NextResponse.json({ ok: true, data: await refreshMatching(founder) });
  } catch (error) {
    return jsonError(error);
  }
}
