import { NextResponse } from "next/server";
import { jsonError } from "@/lib/http";
import { deskSummary } from "@/lib/portal";
import { readSession } from "@/lib/session";

export async function GET() {
  try {
    if (!(await readSession())) return NextResponse.json({ ok: false, message: "Sign in first." }, { status: 401 });
    return NextResponse.json({ ok: true, data: await deskSummary() });
  } catch (error) {
    return jsonError(error);
  }
}
