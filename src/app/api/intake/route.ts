import { NextResponse } from "next/server";
import { bindKey } from "@/features/bind-route";
import { runIntake } from "@/features/intake/server";
import { isSeat, jsonError, requireSeat } from "@/lib/http";

const jsonPost = bindKey(runIntake);

export async function POST(request: Request) {
  if (!(request.headers.get("content-type") ?? "").includes("multipart/form-data")) return jsonPost(request);
  try {
    const seat = await requireSeat();
    if (!isSeat(seat)) return seat;
    const file = (await request.formData()).get("file");
    if (!(file instanceof Blob)) return NextResponse.json({ ok: false, code: "missing_field", message: "Choose a PNG or PDF." }, { status: 400 });
    return NextResponse.json({ ok: true, data: await runIntake(seat, "document", { file }) });
  } catch (error) {
    return jsonError(error);
  }
}
