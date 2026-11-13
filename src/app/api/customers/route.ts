import { NextResponse } from "next/server";
import { isFounder, jsonError, requireFounder } from "@/lib/http";
import { listCustomers } from "@/lib/portal";

export async function GET() {
  try {
    const founder = await requireFounder();
    if (!isFounder(founder)) return founder;
    const data = await listCustomers(founder);
    return NextResponse.json({ ok: true, data });
  } catch (error) {
    return jsonError(error);
  }
}
