import { NextResponse } from "next/server";
import { clearSeat, readSeat, writeSeat } from "@/lib/session";
import { seatByEmail } from "@/lib/seats";
import { forgetSeat, signInSeat } from "@/lib/founder-token";
import { jsonError } from "@/lib/http";

/** POST { email }: signs the demo seat in and mints its founder token (the sign-in screen shows the answer). */
export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => ({}))) as { email?: string };
    const seat = seatByEmail(String(body.email ?? ""));
    if (!seat) return NextResponse.json({ ok: false, code: "unknown_seat", message: "Pick one of the demo founders." }, { status: 400 });
    const minted = await signInSeat(seat);
    await writeSeat(seat.email);
    return NextResponse.json({ ok: true, data: { seat: seat.email, founder_id: minted.founderId, founder_state: minted.founderState, missing_fields: minted.missing, expires_at: minted.expiresAt } });
  } catch (error) {
    return jsonError(error);
  }
}

export async function DELETE() {
  const seat = await readSeat();
  if (seat) forgetSeat(seat);
  await clearSeat();
  return NextResponse.json({ ok: true, data: { signed_out: true } });
}
