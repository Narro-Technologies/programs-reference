import { NextResponse } from "next/server";
import { NarroError } from "./narro";
import { activeFounder, readSession } from "./session";
import type { Founder } from "./types";

export function jsonError(error: unknown): NextResponse {
  if (error instanceof NarroError) {
    return NextResponse.json(
      { ok: false, code: error.code, category: error.category, message: error.message, hint: error.hint, request_id: error.requestId },
      { status: error.status },
    );
  }
  const message = error instanceof Error ? error.message : "Something went wrong.";
  return NextResponse.json({ ok: false, code: "internal_error", message }, { status: 500 });
}

export async function requireFounder(): Promise<Founder | NextResponse> {
  const session = await readSession();
  if (!session) return NextResponse.json({ ok: false, code: "unauthorized", message: "Sign in with a test email." }, { status: 401 });
  const founder = activeFounder(session);
  if (!founder) {
    return NextResponse.json(
      { ok: false, code: "founder_required", message: "Choose a demo seat in the view menu. The operator does not have a list of their own." },
      { status: 409 },
    );
  }
  return founder;
}

export function isFounder(value: Founder | NextResponse): value is Founder {
  return !(value instanceof NextResponse);
}
