"use client";

import { useEngagement } from "@/components/use-engagement";
import { introAccount, introIsOpen } from "@/lib/engagement";
import type { PipelineCard, StatusCode } from "@/lib/types";
import { useState } from "react";

const INVESTOR_MOVES: { code: StatusCode; label: string }[] = [
  { code: "intro_requested", label: "Intro requested" },
  { code: "meeting_booked", label: "Meeting booked" },
  { code: "in_diligence", label: "In diligence" },
  { code: "passed", label: "Passed" },
  { code: "committed", label: "Committed" },
];

const CUSTOMER_MOVES: { code: StatusCode; label: string }[] = [
  { code: "intro_requested", label: "Intro requested" },
  { code: "in_conversation", label: "In conversation" },
  { code: "won", label: "Won" },
  { code: "passed", label: "Passed" },
];

export function PipelineBoard() {
  const { intros, pipeline, summary, error: loadError, loading } = useEngagement();
  const [error, setError] = useState("");

  async function move(card: PipelineCard, status: StatusCode) {
    setError("");
    const response = await fetch("/api/pipeline", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ target_ref: card.target_ref, status }),
    });
    const body = (await response.json()) as { message?: string };
    if (!response.ok) setError(body.message || "That move did not save.");
    else window.dispatchEvent(new Event("portal:refresh"));
  }

  async function withdraw(id: string) {
    setError("");
    const response = await fetch(`/api/intros/${id}/withdraw`, { method: "POST" });
    const body = (await response.json()) as { message?: string };
    if (!response.ok) setError(body.message || "That introduction could not be withdrawn.");
    else window.dispatchEvent(new Event("portal:refresh"));
  }

  return (
    <>
      <p className="kicker">Pipeline</p>
      <h1>People you have already touched</h1>
      <p className="lede">
        A card lands here after you request an introduction or move someone forward.
        {` ${summary.open} of ${summary.openCap} introductions are open, and ${summary.window} of ${summary.windowCap} were used in the last 30 days.`}
        While one is open, that person cannot be requested again.
      </p>
      {error || loadError ? <p className="error">{error || loadError}</p> : null}
      <div className="columns">
        <section className="panel">
          <h2>Cards</h2>
          {loading ? <p className="quiet">Checking the pipeline…</p> : null}
          {!loading && pipeline.length === 0 ? <p className="quiet">Nothing here yet. Open an investor and request an introduction, or mark a meeting booked.</p> : null}
          <div className="pipeline">
            {pipeline.map((card) => {
              const intro = intros.find((item) => item.target_ref === card.target_ref && introIsOpen(item));
              return (
                <article className="pipe" key={card.id}>
                  <div>
                    <strong>{card.name}</strong>
                    <div className="sub">{card.firm} · {card.entity} · {card.status_label}</div>
                    {intro ? <div className="sub">Intro {intro.status_label}. Narro still owns whether it is made.</div> : null}
                  </div>
                  <label className="filter" style={{ minWidth: 160 }}>
                    <span className="sub">Move to</span>
                    <select value={card.status} onChange={(event) => void move(card, event.target.value as StatusCode)}>
                      <option value={card.status}>{card.status_label}</option>
                      {(card.entity === "customer" ? CUSTOMER_MOVES : INVESTOR_MOVES).filter((item) => item.code !== card.status).map((item) => (
                        <option key={item.code} value={item.code}>{item.label}</option>
                      ))}
                    </select>
                  </label>
                </article>
              );
            })}
          </div>
        </section>
        <section className="panel">
          <h2>Introduction requests</h2>
          {intros.length === 0 ? <p className="quiet">No requests yet. The list refreshes while any request is still open.</p> : null}
          {intros.map((intro) => {
            const account = introAccount(intro);
            return (
              <article className="pipe" key={intro.id}>
                <div>
                  <strong>{intro.target_name || intro.target_ref}</strong>
                  <div className="sub">
                    <span className="status-chip" data-open={account.blocked ? "true" : "false"}>{account.title}</span>
                    {" · "}
                    {intro.kind === "path_request" ? "Path" : "Warm intro"}
                  </div>
                  <p className="sub">{account.detail}</p>
                </div>
                {intro.withdrawable ? (
                  <button className="text-link" type="button" onClick={() => void withdraw(intro.id)}>Withdraw</button>
                ) : null}
              </article>
            );
          })}
        </section>
      </div>
    </>
  );
}
