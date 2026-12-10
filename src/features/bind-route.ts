import { NextResponse } from "next/server";
import { isSeat, jsonError, requireSeat } from "@/lib/http";
import type { Seat } from "@/lib/types";

/** A feature's POST route: { action, ...input } in, { ok, data } out. The seat is read from the cookie, never from the body. */
export function bindMember(run: (seat: Seat, action: string, input: Record<string, unknown>) => Promise<unknown>) {
  return async function POST(request: Request) {
    try {
      const seat = await requireSeat();
      if (!isSeat(seat)) return seat;
      const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
      return NextResponse.json({ ok: true, data: await run(seat, String(body.action ?? ""), body) });
    } catch (error) {
      return jsonError(error);
    }
  };
}

/** A partner-key feature (program-level calls: roster, billing, intake, modules). Still needs a signed-in demo seat; the key stays on the server. */
export const bindKey = bindMember;
