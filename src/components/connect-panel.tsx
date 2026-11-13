"use client";

import { useEffect, useState } from "react";

type View = {
  mode: "sample" | "live";
  keyConfigured: boolean;
  baseUrl: string;
  ping?: unknown;
  message?: string;
};

export function ConnectPanel({ incubator }: { incubator: boolean }) {
  const [view, setView] = useState<View | null>(null);
  const [error, setError] = useState("");
  const [pending, setPending] = useState("");

  async function load() {
    const response = await fetch("/api/connection");
    const body = (await response.json()) as View;
    if (!response.ok) setError(body.message || "Connection status did not load.");
    else setView(body);
  }

  useEffect(() => {
    void load();
  }, []);

  async function act(payload: { mode?: "sample" | "live"; ping?: boolean }) {
    setPending(payload.ping ? "ping" : payload.mode || "");
    setError("");
    const response = await fetch("/api/connection", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const body = (await response.json()) as View;
    setPending("");
    if (!response.ok) {
      setError(body.message || "That did not connect.");
      return;
    }
    setView(body);
    window.dispatchEvent(new Event("portal:refresh"));
  }

  return (
    <>
      <p className="kicker">Connect</p>
      <h1>Point the portal at Narro</h1>
      <p className="lede">The investor, customer, and pipeline pages read this key’s programs API. Sample rows stay off while the key is set.</p>
      {error ? <p className="error">{error}</p> : null}
      <div className="stats">
        <article className="table-card stat"><b style={{ fontSize: 22 }}>{view?.mode === "live" ? "Live" : "Sample"}</b><span>Data source</span></article>
        <article className="table-card stat"><b style={{ fontSize: 22 }}>{view?.keyConfigured ? "Set" : "Missing"}</b><span>Programs key</span></article>
      </div>
      <section className="panel">
        <h2>Server settings</h2>
        <p className="quiet">Base URL: <code>{view?.baseUrl ?? "https://api.thenarro.com/programs/v1"}</code></p>
        <pre>{`NARRO_PROGRAMS_API_KEY=
NARRO_PROGRAMS_API_BASE_URL=https://api.thenarro.com/programs/v1`}</pre>
        <p>The key stays in <code>.env</code> on this server. It is never sent to the browser.</p>
        {incubator ? (
          <div className="actions">
            {view?.keyConfigured ? null : <button className="primary" type="button" disabled={pending === "live"} onClick={() => void act({ mode: "live" })}>Use live API</button>}
            <button className="secondary" type="button" disabled={pending === "ping"} onClick={() => void act({ ping: true })}>Ping Narro</button>
          </div>
        ) : (
          <p className="quiet">Sign in as the incubator desk to switch the source or ping. Founders only read their own list.</p>
        )}
        {view?.ping ? <pre>{JSON.stringify(view.ping, null, 2)}</pre> : null}
      </section>
      <section className="panel" style={{ marginTop: 16 }}>
        <h2>Roster the test emails</h2>
        <p>Tokens are minted with <code>program_email</code> and <code>member_id</code>. The demo seats use <code>EX-01</code> through <code>EX-10</code>. An email that is not on the roster is added when the cohort enrolls unknown members.</p>
      </section>
    </>
  );
}
