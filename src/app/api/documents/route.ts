import { NextResponse } from "next/server";
import { bindMember } from "@/features/bind-route";
import { runDocuments, runUpload } from "@/features/documents/server";
import { isSeat, jsonError, requireSeat } from "@/lib/http";

const json = bindMember(runDocuments);

export async function POST(request: Request) {
  // Uploads arrive as multipart (file, kind, title, visibility); every other action is JSON { action, ... }.
  if (!(request.headers.get("content-type") ?? "").includes("multipart/form-data")) return json(request);
  try {
    const seat = await requireSeat();
    if (!isSeat(seat)) return seat;
    const form = await request.formData();
    const file = form.get("file");
    const kind = String(form.get("kind") ?? "");
    if (!(file instanceof File) || !kind) return NextResponse.json({ ok: false, code: "missing_argument", message: "Send a file and a kind." }, { status: 400 });
    const data = await runUpload(seat, file, kind, String(form.get("title") ?? "").trim(), String(form.get("visibility") ?? ""));
    return NextResponse.json({ ok: true, data });
  } catch (error) {
    return jsonError(error);
  }
}
