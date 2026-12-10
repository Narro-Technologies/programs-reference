"use client";

import { useEffect, useState } from "react";
import { postFeature } from "../feature-frame";
import { dateText } from "../matches/parts";

type Card = { id: string; target_ref: string; entity: "investor" | "customer" | string; name: string; status: string; origin?: string; intro_made?: boolean; note?: string; updated_at?: string };
type Intro = { id: string; status: string; status_label?: string; kind?: string; ask_type?: string; target_ref?: string; withdrawable?: boolean; updated_at?: string };
type Overview = { pipeline: { data?: Card[] }; intros: { data?: Intro[] } };

// Founders move cards by hand, except to a made intro or a verified meeting (the API refuses those).
const MOVES: { code: string; label: string }[] = [
  { code: "not_contacted", label: "Not contacted" },
  { code: "intro_requested", label: "Intro requested" },
  { code: "meeting_booked", label: "Meeting booked" },
  { code: "in_diligence", label: "In diligence" },
  { code: "committed", label: "Committed" },
  { code: "passed", label: "Passed" },
];

export function PipelineView() {
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState("");

  async function load() {
    try {
      setData((await postFeature("/api/pipeline", "overview")) as Overview);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The call failed.");
    }
  }
  useEffect(() => { void load(); }, []);

  async function act(action: string, extra: Record<string, unknown>) {
    setError("");
    try {
      await postFeature("/api/pipeline", action, extra);
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The call failed.");
    }
  }

  // Customers are not part of the API any more (410 customers_removed): only investor cards are shown.
  const cards = (data?.pipeline.data ?? []).filter((card) => card.entity !== "customer");
  const intros = data?.intros.data ?? [];

  return (
    <>
      <p className="kicker">PIPELINE</p>
      <h1>People you have already touched</h1>
      <p className="lede">A card lands here after you ask for an introduction on a pair, or move someone forward by hand. Narro still decides whether an introduction is made.</p>
      {error ? <p className="error">{error}</p> : null}
      {!data && !error ? <p className="quiet">Loading.</p> : null}
      <div className="columns">
        <section className="panel">
          <h2>Cards</h2>
          {data && cards.length === 0 ? <p className="quiet">Nothing here yet. Request an introduction from a pair on the Matches screen.</p> : null}
          <div className="pipeline">
            {cards.map((card) => (
              <article className="pipe" key={card.id}>
                <div>
                  <strong>{card.name}</strong>
                  <div className="sub">{[card.status.replace(/_/g, " "), card.intro_made ? "intro made" : "", card.updated_at ? `Updated ${dateText(card.updated_at)}` : ""].filter(Boolean).join(" · ")}</div>
                </div>
                <label className="filter" style={{ minWidth: 160 }}>
                  <span className="sub">Move to</span>
                  <select value={card.status} onChange={(event) => void act("move", { target_ref: card.target_ref, status: event.target.value })}>
                    {MOVES.some((m) => m.code === card.status) ? null : <option value={card.status}>{card.status.replace(/_/g, " ")}</option>}
                    {MOVES.map((m) => <option key={m.code} value={m.code}>{m.label}</option>)}
                  </select>
                </label>
              </article>
            ))}
          </div>
        </section>
        <section className="panel">
          <h2>Introduction requests</h2>
          {data && intros.length === 0 ? <p className="quiet">No requests yet.</p> : null}
          {intros.map((intro) => (
            <article className="pipe" key={intro.id}>
              <div>
                <strong>{(intro.ask_type ?? "Introduction").replace(/_/g, " ")}</strong>
                <div className="sub"><span className="status-chip">{intro.status_label ?? intro.status}</span> · {intro.id}</div>
              </div>
              {intro.withdrawable ? <button className="text-link" type="button" onClick={() => void act("withdraw", { id: intro.id })}>Withdraw</button> : null}
            </article>
          ))}
        </section>
      </div>
    </>
  );
}
