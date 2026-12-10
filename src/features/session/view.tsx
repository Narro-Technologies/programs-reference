"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { SEATS } from "@/lib/seats";

type Signed = { seat: string; founder_id: string; founder_state: string; missing_fields: string[]; expires_at: string | null };

/** Screen 1: sign in as a demo founder. The partner key mints a founder token on the server; the browser sees only the answer. */
export function SignInView() {
  const router = useRouter();
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [signed, setSigned] = useState<Signed | null>(null);

  async function sign(email: string) {
    setBusy(email);
    setError("");
    try {
      const data = (await fetch("/api/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      }).then(async (r) => {
        const body = await r.json();
        if (!r.ok) throw new Error([body.message, body.code && `(${body.code})`, body.hint && `Next: ${body.hint}`, body.request_id && `Request ${body.request_id}.`].filter(Boolean).join(" "));
        return body.data as Signed;
      }));
      setSigned(data);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Sign-in failed.");
    } finally {
      setBusy("");
    }
  }

  return (
    <>
      <p className="kicker">Screen 1</p>
      <h1>Sign in as a demo founder</h1>
      <p className="lede">Each button mints a founder token with your sandbox partner key. The token stays on the server. Pick a founder, then open the screens in order.</p>
      <section className="panel">
        <div className="cards">
          {SEATS.map((seat) => (
            <button key={seat.email} className="primary" type="button" disabled={Boolean(busy)} onClick={() => sign(seat.email)}>
              {busy === seat.email ? "Signing in" : `Sign in as ${seat.name}`}
              <span className="sub">{seat.company}</span>
            </button>
          ))}
        </div>
        {error ? <p className="error">{error}</p> : null}
        {signed ? (
          <div className="ok">
            <p>Signed in as {signed.seat}. Founder {signed.founder_id || "(id not returned)"}, state {signed.founder_state || "not returned"}.</p>
            {signed.missing_fields.length ? <p className="note">Still missing: {signed.missing_fields.join(", ")}. The profile screen shows what each one unlocks.</p> : null}
            <button className="secondary" type="button" onClick={() => router.push("/profile")}>Open company profile</button>
          </div>
        ) : null}
      </section>
    </>
  );
}
