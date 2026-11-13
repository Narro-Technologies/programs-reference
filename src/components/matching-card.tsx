"use client";

import { useEffect, useState } from "react";

type Status = { state?: string; message?: string; founder_id?: string; next_step?: { label?: string } };

export function MatchingCard() {
  const [status, setStatus] = useState<Status | null>(null);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  async function load() {
    const response = await fetch("/api/matching");
    const body = (await response.json()) as { data?: Status; message?: string };
    if (!response.ok) setError(body.message || "Matching status did not load.");
    else {
      setError("");
      setStatus(body.data ?? null);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function refresh() {
    setPending(true);
    setError("");
    const response = await fetch("/api/matching", { method: "POST" });
    const body = (await response.json()) as { data?: Status; message?: string };
    setPending(false);
    if (!response.ok) setError(body.message || "Matches were not refreshed.");
    else {
      setStatus(body.data ?? null);
      window.dispatchEvent(new Event("portal:refresh"));
    }
  }

  return (
    <section className="panel">
      <h2>Match status</h2>
      <p className="quiet">{status?.message || "The programs API prepares this seat’s investor list."}</p>
      <p><strong>{status?.state || "Loading"}</strong>{status?.next_step?.label ? ` · ${status.next_step.label}` : ""}</p>
      <button className="secondary" type="button" disabled={pending} onClick={() => void refresh()}>
        {pending ? "Refreshing" : "Refresh matches"}
      </button>
      {error ? <p className="error">{error}</p> : null}
    </section>
  );
}
