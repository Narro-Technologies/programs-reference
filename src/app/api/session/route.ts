import { NextResponse } from "next/server";
import { FOUNDERS, INCUBATOR, founderByEmail } from "@/lib/founders";
import { clearSession, readSession, writeSession } from "@/lib/session";

export async function GET() {
  const session = await readSession();
  if (!session) return NextResponse.json({ ok: false }, { status: 401 });
  return NextResponse.json({ ok: true, session });
}

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as { email?: string; previewEmail?: string } | null;
  const email = body?.email?.trim().toLowerCase();
  if (!email) return NextResponse.json({ ok: false, message: "Enter an email." }, { status: 400 });

  if (body?.previewEmail !== undefined) {
    const session = await readSession();
    if (!session || session.role !== "incubator") {
      return NextResponse.json({ ok: false, message: "Only the operator can switch seats." }, { status: 403 });
    }
    const founder = founderByEmail(body.previewEmail);
    if (!founder) return NextResponse.json({ ok: false, message: "That seat is not in the demo roster." }, { status: 404 });
    await writeSession({ ...session, previewEmail: founder.email });
    return NextResponse.json({ ok: true });
  }

  if (email === INCUBATOR.email) {
    await writeSession({ email, role: "incubator", previewEmail: FOUNDERS[0]?.email });
    return NextResponse.json({ ok: true, role: "incubator" });
  }

  const founder = founderByEmail(email);
  if (!founder) {
    return NextResponse.json(
      { ok: false, message: "That email is not a demo seat. The operator can open the ten example seats." },
      { status: 404 },
    );
  }
  await writeSession({ email: founder.email, role: "founder" });
  return NextResponse.json({ ok: true, role: "founder" });
}

export async function DELETE() {
  await clearSession();
  return NextResponse.json({ ok: true });
}
