import { NextResponse } from "next/server";
import { isFounder, jsonError, requireFounder } from "@/lib/http";
import { listPipeline, updatePipeline } from "@/lib/portal";
import type { StatusCode } from "@/lib/types";

export async function GET() {
  try {
    const founder = await requireFounder();
    if (!isFounder(founder)) return founder;
    return NextResponse.json({ ok: true, data: await listPipeline(founder) });
  } catch (error) {
    return jsonError(error);
  }
}

export async function PATCH(request: Request) {
  try {
    const founder = await requireFounder();
    if (!isFounder(founder)) return founder;
    const body = (await request.json().catch(() => null)) as { target_ref?: string; status?: StatusCode; note?: string } | null;
    if (!body?.target_ref || !body.status) {
      return NextResponse.json({ ok: false, message: "Name the person and the status." }, { status: 400 });
    }
    const card = await updatePipeline(founder, { target_ref: body.target_ref, status: body.status, note: body.note });
    return NextResponse.json({ ok: true, data: card });
  } catch (error) {
    return jsonError(error);
  }
}
