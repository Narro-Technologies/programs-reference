import { NextResponse } from "next/server";
import { isFounder, jsonError, requireFounder } from "@/lib/http";
import { listIntros, requestIntro } from "@/lib/portal";
import type { AskType } from "@/lib/types";

const ASKS = new Set(["investment_conversation", "advice", "customer_pilot", "partnership"]);

export async function GET() {
  try {
    const founder = await requireFounder();
    if (!isFounder(founder)) return founder;
    return NextResponse.json({ ok: true, data: await listIntros(founder) });
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(request: Request) {
  try {
    const founder = await requireFounder();
    if (!isFounder(founder)) return founder;
    const body = (await request.json().catch(() => null)) as { target_ref?: string; ask_type?: string; message?: string } | null;
    const ask = body?.ask_type ?? "investment_conversation";
    if (!ASKS.has(ask)) return NextResponse.json({ ok: false, message: "Choose what you are asking for." }, { status: 400 });
    const intro = await requestIntro(founder, {
      target_ref: body?.target_ref ?? "",
      ask_type: ask as AskType,
      message: body?.message ?? "",
    });
    return NextResponse.json({ ok: true, data: intro }, { status: 201 });
  } catch (error) {
    return jsonError(error);
  }
}
