import { NextResponse } from "next/server";
import { jsonError } from "@/lib/http";
import { materialList } from "@/lib/portal";
import { readSession } from "@/lib/session";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    if (!(await readSession())) return NextResponse.json({ ok: false, message: "Sign in first." }, { status: 401 });
    const { id } = await context.params;
    return NextResponse.json({ ok: true, data: await materialList(id) });
  } catch (error) {
    return jsonError(error);
  }
}
