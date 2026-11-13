import { NextResponse } from "next/server";
import { jsonError } from "@/lib/http";
import { connectionView, runPing, switchMode } from "@/lib/portal";
import { readSession } from "@/lib/session";
import type { DataMode } from "@/lib/types";

export async function GET() {
  const session = await readSession();
  if (!session) return NextResponse.json({ ok: false, message: "Sign in first." }, { status: 401 });
  return NextResponse.json({ ok: true, ...(await connectionView()) });
}

export async function POST(request: Request) {
  try {
    const session = await readSession();
    if (!session || session.role !== "incubator") {
      return NextResponse.json({ ok: false, message: "The incubator desk switches the data source." }, { status: 403 });
    }
    const body = (await request.json().catch(() => null)) as { mode?: DataMode; ping?: boolean } | null;
    if (body?.ping) {
      const result = await runPing();
      return NextResponse.json({ ok: true, ...(await connectionView()), ping: result });
    }
    if (body?.mode === "sample" || body?.mode === "live") {
      await switchMode(body.mode);
      return NextResponse.json({ ok: true, ...(await connectionView()) });
    }
    return NextResponse.json({ ok: false, message: "Choose sample or live." }, { status: 400 });
  } catch (error) {
    return jsonError(error);
  }
}
