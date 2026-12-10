import { createHmac, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { signingSecrets } from "@/features/webhooks/secrets";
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

/** True when any known secret signs this body. Several secrets can be live (one per endpoint registered here, plus NARRO_WEBHOOK_SECRET). */
function verify(secrets: string[], signature: string | null, raw: string): "ok" | "bad_signature" | "stale_timestamp" {
  const { t, v1 } = parseSignature(signature);
  if (!t || !/^\d+$/.test(t) || !v1.length) return "bad_signature";
  if (Math.abs(Date.now() / 1000 - Number(t)) > TOLERANCE_SECONDS) return "stale_timestamp";
  const match = secrets.some((secret) => {
    const expected = Buffer.from(createHmac("sha256", secret).update(`${t}.${raw}`, "utf8").digest("hex"), "utf8");
    return v1.some((candidate) => {
      const given = Buffer.from(candidate, "utf8");
      return given.length === expected.length && timingSafeEqual(given, expected);
    });
  });
  return match ? "ok" : "bad_signature";
}

export async function POST(request: Request) {
  const raw = await request.text(); // the signed bytes: never re-serialize
  let body: Record<string, unknown>;
  try {
    body = JSON.parse(raw) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ ok: false, code: "bad_body" }, { status: 400 });
  }
  const secrets = signingSecrets();

  // Endpoint verification happens when an endpoint is created, before its secret has been returned to this server, so the first challenge
  // cannot be checked against it. Echoing a challenge discloses nothing and starts nothing. With a secret known, the signature must hold.
  if (body.type === "endpoint.verification") {
    if (secrets.length && verify(secrets, request.headers.get("narro-signature"), raw) !== "ok") return NextResponse.json({ ok: false, code: "bad_signature" }, { status: 400 });
    return NextResponse.json({ challenge: body.challenge });
  }

  // Every other delivery is trusted only on its signature.
  if (!secrets.length) return NextResponse.json({ ok: false, code: "config_missing", message: "No webhook signing secret is known to this server. Register the endpoint here, or set NARRO_WEBHOOK_SECRET." }, { status: 503 });
  const verdict = verify(secrets, request.headers.get("narro-signature"), raw);
  if (verdict !== "ok") return NextResponse.json({ ok: false, code: verdict }, { status: 400 });

  const id = typeof body.id === "string" ? body.id : "";
  // The headers are not signed, the body is: the event id comes from the body, and an edited header is refused.
  const header = request.headers.get("narro-event-id");
  if (!id || (header && header !== id)) return NextResponse.json({ ok: false, code: "event_id_mismatch" }, { status: 400 });

  if (!seen(id)) record(body);
  return NextResponse.json({ ok: true }); // 2xx quickly (Narro waits 10 seconds); the console does the processing
}
