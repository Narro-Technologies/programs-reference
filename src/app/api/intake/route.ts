import { NextResponse } from "next/server";
import { bindMember } from "@/features/bind-route";
import { runIntake } from "@/features/intake/server";
import { isFounder, jsonError, requireFounder } from "@/lib/http";

const jsonPost = bindMember(runIntake);

export async function POST(request: Request) {
  const type = request.headers.get("content-type") ?? "";
  if (!type.includes("multipart/form-data")) return jsonPost(request);
  try {
    const founder = await requireFounder();
    if (!isFounder(founder)) return founder;
    const form = await request.formData();
    const file = form.get("file");
    if (!(file instanceof Blob)) return NextResponse.json({ ok: false, message: "Choose a PNG or PDF." }, { status: 400 });
    return NextResponse.json({ ok: true, data: await runIntake(founder, "document", { file }) });
  } catch (error) {
    return jsonError(error);
  }
}
