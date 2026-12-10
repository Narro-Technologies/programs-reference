import { cookies } from "next/headers";
import { seatByEmail } from "./seats";
import type { Seat } from "./types";

// The demo remembers which fictional seat is signed in. The founder token itself stays on the server (founder-token.ts).
const COOKIE = "demo_seat";

export async function readSeat(): Promise<Seat | null> {
  const jar = await cookies();
  const email = jar.get(COOKIE)?.value;
  return email ? seatByEmail(email) ?? null : null;
}

export async function writeSeat(email: string): Promise<void> {
  const jar = await cookies();
  jar.set(COOKIE, email, { httpOnly: true, sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 7 });
}

export async function clearSeat(): Promise<void> {
  const jar = await cookies();
  jar.delete(COOKIE);
}
