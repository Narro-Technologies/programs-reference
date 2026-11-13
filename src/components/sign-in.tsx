"use client";

import { FOUNDERS, INCUBATOR } from "@/lib/founders";
import { useState } from "react";

export function SignIn() {
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState("");

  async function enter(next: string) {
    setPending(next);
    setError("");
    const response = await fetch("/api/session", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: next }),
    });
    const body = (await response.json()) as { message?: string };
    if (!response.ok) {
      setPending("");
      setError(body.message || "Sign-in did not go through.");
      return;
    }
    window.location.href = "/investors";
  }

  return (
    <main className="sign-wrap">
      <section className="sign-hero">
        <div>
          <div className="brand" style={{ marginBottom: 28 }}>
            <span className="mark">Ex</span>
            <span>
              <span className="brand-name" style={{ color: "#fff" }}>Reference</span>
              <span className="brand-sub" style={{ color: "rgba(255,255,255,0.75)", display: "block" }}>Programs API example</span>
            </span>
          </div>
          <h1>A client you can copy.</h1>
          <p>Sign in as the operator to switch demo seats, or sign in as one seat. With a programs key in the server environment, every screen calls that key’s cohort.</p>
        </div>
        <p style={{ opacity: 0.85 }}>The browser never sees the partner key or a member token.</p>
      </section>
      <section className="sign-side">
        <h2 style={{ marginTop: 0, letterSpacing: "-0.03em" }}>Sign in</h2>
        <p className="quiet">The operator can open any demo seat. A seat only sees its own list.</p>
        <button className="desk-btn" type="button" onClick={() => enter(INCUBATOR.email)} disabled={Boolean(pending)}>
          <span className="avatar">{INCUBATOR.initials}</span>
          <span>
            <strong>Operator</strong>
            <span className="sub" style={{ display: "block" }}>{INCUBATOR.email}</span>
          </span>
        </button>
        <div className="sign-card" style={{ marginTop: 12 }}>
          {FOUNDERS.map((founder) => (
            <button key={founder.email} className="founder-btn" type="button" onClick={() => enter(founder.email)} disabled={Boolean(pending)}>
              <span className="avatar" style={{ background: "#e7f3ef", color: "#0c5c48" }}>{founder.initials}</span>
              <span style={{ flex: 1 }}>
                <strong>{String(founder.index).padStart(2, "0")} · {founder.name}</strong>
                <span className="sub" style={{ display: "block" }}>{founder.company} · {founder.email}</span>
              </span>
            </button>
          ))}
        </div>
        <form
          className="manual"
          onSubmit={(event) => {
            event.preventDefault();
            if (email.trim()) void enter(email);
          }}
        >
          <input
            aria-label="Test email"
            placeholder="Or type a demo email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            autoComplete="username"
          />
          <button className="primary" type="submit" disabled={Boolean(pending)}>Enter</button>
        </form>
        {error ? <p className="error">{error}</p> : null}
      </section>
    </main>
  );
}
