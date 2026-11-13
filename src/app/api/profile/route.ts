import { NextResponse } from "next/server";
import { isFounder, jsonError, requireFounder } from "@/lib/http";
import { accountStatus, saveProfile } from "@/lib/portal";

export async function GET() {
  try {
    const founder = await requireFounder();
    if (!isFounder(founder)) return founder;
    return NextResponse.json({ ok: true, data: await accountStatus(founder) });
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(request: Request) {
  try {
    const founder = await requireFounder();
    if (!isFounder(founder)) return founder;
    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    return NextResponse.json({ ok: true, data: await saveProfile(founder, body ?? {}) });
  } catch (error) {
    return jsonError(error);
  }
}
