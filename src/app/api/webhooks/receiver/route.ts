import { createHmac, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { record, seen } from "@/features/webhooks/store";

// Public on purpose: Narro calls this with no session. It trusts nothing but the signature.
// Narro-Signature: t=<unix seconds>,v1=<hex>[,v1=<hex>]. v1 = hex HMAC-SHA256(secret, `${t}.${raw body}`). One v1 per live secret (rotation).
const TOLERANCE_SECONDS = 300;

function parseSignature(value: string | null): { t: string | null; v1: string[] } {
  const out: { t: string | null; v1: string[] } = { t: null, v1: [] };
  for (const part of (value ?? "").split(",")) {
    const eq = part.indexOf("=");
    if (eq < 1) continue;
    const name = part.slice(0, eq).trim();
    const val = part.slice(eq + 1).trim();
    if (name === "t" && out.t === null) out.t = val;
    else if (name === "v1" && /^[0-9a-f]{64}$/i.test(val)) out.v1.push(val.toLowerCase());
  }
  return out;
}

function verify(secret: string, signature: string | null, raw: string): "ok" | "bad_signature" | "stale_timestamp" {
  const { t, v1 } = parseSignature(signature);
  if (!t || !/^\d+$/.test(t) || !v1.length) return "bad_signature";
  if (Math.abs(Date.now() / 1000 - Number(t)) > TOLERANCE_SECONDS) return "stale_timestamp";
  const expected = Buffer.from(createHmac("sha256", secret).update(`${t}.${raw}`, "utf8").digest("hex"), "utf8");
  const match = v1.some((candidate) => {
    const given = Buffer.from(candidate, "utf8");
    return given.length === expected.length && timingSafeEqual(given, expected);
  });
  return match ? "ok" : "bad_signature";
}

export async function POST(request: Request) {
  const secret = process.env.NARRO_WEBHOOK_SECRET;
  if (!secret) return NextResponse.json({ ok: false, code: "config_missing", message: "NARRO_WEBHOOK_SECRET is not set on the server." }, { status: 503 });

  const raw = await request.text(); // the signed bytes: never re-serialize
  const verdict = verify(secret, request.headers.get("narro-signature"), raw);
  if (verdict !== "ok") return NextResponse.json({ ok: false, code: verdict }, { status: 400 });

  let body: Record<string, unknown>;
  try {
    body = JSON.parse(raw) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ ok: false, code: "bad_body" }, { status: 400 });
  }
  const id = typeof body.id === "string" ? body.id : "";
  // The headers are not signed, the body is: the event id comes from the body, and an edited header is refused.
  const header = request.headers.get("narro-event-id");
  if (!id || (header && header !== id)) return NextResponse.json({ ok: false, code: "event_id_mismatch" }, { status: 400 });

  // Endpoint verification: echo the challenge so the endpoint becomes enabled.
  if (body.type === "endpoint.verification") return NextResponse.json({ challenge: body.challenge });

  if (!seen(id)) record(body);
  return NextResponse.json({ ok: true }); // 2xx quickly (Narro waits 10 seconds); the console does the processing
}
