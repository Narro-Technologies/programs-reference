import { NextResponse } from "next/server";
import { isFounder, jsonError, requireFounder } from "@/lib/http";
import { readSession } from "@/lib/session";
import type { Founder } from "@/lib/types";

export function bindMember(run: (founder: Founder, action: string, input: Record<string, unknown>) => Promise<unknown>) {
  return async function POST(request: Request) {
    try {
      const founder = await requireFounder();
      if (!isFounder(founder)) return founder;
      const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
      return NextResponse.json({ ok: true, data: await run(founder, String(body.action ?? ""), body) });
    } catch (error) {
      return jsonError(error);
    }
  };
}

export function bindKey(run: (action: string, input: Record<string, unknown>) => Promise<unknown>) {
  return async function POST(request: Request) {
    try {
      if (!(await readSession())) return NextResponse.json({ ok: false, message: "Sign in first." }, { status: 401 });
      const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
      return NextResponse.json({ ok: true, data: await run(String(body.action ?? ""), body) });
    } catch (error) {
      return jsonError(error);
    }
  };
}
