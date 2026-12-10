import { NextResponse } from "next/server";
import { NarroError } from "../../narro";
import { readSeat } from "./session";
import type { Seat } from "./types";

/** Every failure answers the code, the message, the hint and the request id: what the API said, nothing invented. */
export function jsonError(error: unknown): NextResponse {
  if (error instanceof NarroError) {
    const body = error.body as Record<string, unknown> | null;
    return NextResponse.json(
      {
        ok: false,
        code: error.code,
        category: error.category,
        message: error.message,
        field: error.field,
        hint: error.hint,
        send: body?.send ?? null,
        missing: error.missing,
        recommended: error.recommended,
        feature: error.feature,
        fix: error.fixCall,
        errors: error.errors,
        replaced_by: body?.replaced_by ?? null,
        docs_url: error.docsUrl,
        request_id: error.requestId,
      },
      { status: error.status || 500 },
    );
  }
  const message = error instanceof Error ? error.message : "Something went wrong.";
  return NextResponse.json({ ok: false, code: "internal_error", message }, { status: 500 });
}

export async function requireSeat(): Promise<Seat | NextResponse> {
  const seat = await readSeat();
  if (!seat) return NextResponse.json({ ok: false, code: "unauthorized", message: "Sign in as a demo founder first." }, { status: 401 });
  return seat;
}

export function isSeat(value: Seat | NextResponse): value is Seat {
  return !(value instanceof NextResponse);
}
