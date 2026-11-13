import { NextResponse } from "next/server";
import { jsonError } from "@/lib/http";
import { moduleList } from "@/lib/portal";
import { readSession } from "@/lib/session";

export async function GET() {
  try {
    if (!(await readSession())) return NextResponse.json({ ok: false, message: "Sign in first." }, { status: 401 });
    return NextResponse.json({ ok: true, data: await moduleList() });
  } catch (error) {
    return jsonError(error);
  }
}
