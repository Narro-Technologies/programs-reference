"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { postFeature } from "../feature-frame";
import { Avatar, ChipRow, FitBadge, Opp, OppCard, Reasons, Requirement } from "./parts";

type PairMatch = {
  slot: string;
  name: string;
  firm_name?: string;
  kind_label?: string;
  fit?: { band?: string; score?: number };
  why?: string;
  chips?: { sectors?: string[]; cheque?: string; stage?: string };
  reasons?: { text: string; evidence?: string[] }[];
  gaps?: string[];
  intro?: { id: string; status: string; status_label?: string };
};
export type Pair = {
  id: string;
  sequence?: number;
  current?: boolean;
  offered_at?: string;
  expires_at?: string;
  subject?: { text?: string; fit_line?: string };
  matches?: PairMatch[];
};
type Page<T> = { data: T[]; next_cursor?: string | null };
type KindStatus = { kind: string; state: string; offered?: number; requirements?: Requirement[]; missing?: string[] };
type OppStatus = { state: string; message?: string; kinds: KindStatus[] };
type PairStatus = { state: string; message?: string; requirements?: Requirement[]; missing?: string[] };

const TABS = [
  { id: "intros", label: "Introductions" },
  { id: "program", label: "Grants and programs" },
  { id: "service", label: "Services" },
  { id: "pilot", label: "Pilots" },
] as const;
type TabId = (typeof TABS)[number]["id"];

function Missing({ requirements, missing }: { requirements?: Requirement[]; missing?: string[] }) {
  const open = (requirements ?? []).filter((r) => !r.ok);
  if (open.length === 0 && !(missing && missing.length)) return null;
  return (
    <ul>
      {open.length
        ? open.map((r) => <li key={r.key}>{r.label}{r.send ? <span className="sub">Send: {r.send}</span> : null}</li>)
        : (missing ?? []).map((key) => <li key={key}>{key}</li>)}
    </ul>
  );
}

function PairCard({ pair }: { pair: Pair }) {
  return (
    <article className="panel">
      <div className="badges" style={{ flexWrap: "wrap" }}>
        {pair.current ? <span className="badge">Current</span> : <span className="badge">Earlier</span>}
        {pair.expires_at ? <span className="status-chip">Expires: {new Date(pair.expires_at).toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric", timeZone: "UTC" })}</span> : null}
      </div>
      <h2>{pair.subject?.text || "Introduction pair"}</h2>
      {pair.subject?.fit_line ? <p className="quiet">{pair.subject.fit_line}</p> : null}
      <div className="columns">
        {(pair.matches ?? []).map((m) => (
          <section key={m.slot} style={{ borderTop: "1px solid var(--line)", paddingTop: 12 }}>
            <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
              <Avatar name={m.name} initials={m.name.split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase()} />
              <div>
                <b>{m.name}</b>
                <div className="sub">{[m.kind_label, m.firm_name].filter(Boolean).join(" · ")}</div>
                <div className="badges" style={{ marginTop: 6 }}>
                  <FitBadge fit={m.fit} />
                  {m.intro ? <span className="status-chip">{m.intro.status_label || m.intro.status}</span> : null}
                </div>
              </div>
            </div>
            {m.why ? <p>{m.why}</p> : null}
            <ChipRow chips={[m.chips?.stage ? { label: "Stage", value: m.chips.stage } : null, m.chips?.cheque ? { label: "Check size", value: m.chips.cheque } : null, ...(m.chips?.sectors ?? []).map((s) => ({ label: "Sector", value: s }))].filter((c): c is { label: string; value: string } => c !== null)} />
            <Reasons reasons={m.reasons} gaps={m.gaps} />
          </section>
        ))}
      </div>
      <div className="actions">
        <Link className="secondary" href={`/matches/${pair.id}`}>Open pair</Link>
      </div>
    </article>
  );
}

function Intros() {
  const [current, setCurrent] = useState<Page<Pair> | null>(null);
  const [history, setHistory] = useState<Page<Pair> | null>(null);
  const [status, setStatus] = useState<PairStatus | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(true);

  useEffect(() => {
    let live = true;
    Promise.all([
      postFeature("/api/matches", "pairs", { scope: "current" }) as Promise<Page<Pair>>,
      postFeature("/api/matches", "pairs", { scope: "history" }) as Promise<Page<Pair>>,
    ])
      .then(async ([a, b]) => {
        if (!live) return;
        setCurrent(a);
        setHistory(b);
        if (a.data.length + b.data.length === 0) setStatus((await postFeature("/api/matches", "pairsStatus")) as PairStatus);
      })
      .catch((cause) => live && setError(cause instanceof Error ? cause.message : "The call failed."))
      .finally(() => live && setBusy(false));
    return () => {
      live = false;
    };
  }, []);

  async function more(scope: "current" | "history") {
    const page = scope === "current" ? current : history;
    if (!page?.next_cursor) return;
    try {
      const next = (await postFeature("/api/matches", "pairs", { scope, cursor: page.next_cursor })) as Page<Pair>;
      const merged = { data: [...page.data, ...next.data], next_cursor: next.next_cursor };
      if (scope === "current") setCurrent(merged);
      else setHistory(merged);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The call failed.");
    }
  }

  if (busy) return <p className="quiet">Loading introductions.</p>;
  const empty = (current?.data.length ?? 0) + (history?.data.length ?? 0) === 0;
  return (
    <>
      {error ? <p className="error">{error}</p> : null}
      {empty && !error ? (
        <section className="panel">
          <h2>No introductions yet</h2>
          {status?.state === "needs_fields" ? <p>Narro needs these before it can offer introductions.</p> : <p>Nothing fits yet.</p>}
          {status?.state === "sandbox" && status.message ? <p>{status.message}</p> : null}
          <Missing requirements={status?.requirements} missing={status?.missing} />
        </section>
      ) : null}
      {(current?.data.length ?? 0) > 0 ? <p className="section-label">CURRENT</p> : null}
      <div className="cards">{current?.data.map((pair) => <PairCard key={pair.id} pair={pair} />)}</div>
      {current?.next_cursor ? <button className="secondary" onClick={() => more("current")}>Load more</button> : null}
      {(history?.data.length ?? 0) > 0 ? <p className="section-label">HISTORY</p> : null}
      <div className="cards">{history?.data.map((pair) => <PairCard key={pair.id} pair={pair} />)}</div>
      {history?.next_cursor ? <button className="secondary" onClick={() => more("history")}>Load more</button> : null}
    </>
  );
}

function Opportunities({ kind }: { kind: "program" | "service" | "pilot" }) {
  const [page, setPage] = useState<Page<Opp> | null>(null);
  const [status, setStatus] = useState<KindStatus | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(true);

  const load = useCallback(async () => {
    try {
      const first = (await postFeature("/api/matches", "list", { kind })) as Page<Opp>;
      setPage(first);
      if (first.data.length === 0) {
        const all = (await postFeature("/api/matches", "status")) as OppStatus;
        setStatus(all.kinds.find((k) => k.kind === kind) ?? { kind, state: all.state });
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The call failed.");
    } finally {
      setBusy(false);
    }
  }, [kind]);

  useEffect(() => {
    void load();
  }, [load]);

  async function more() {
    if (!page?.next_cursor) return;
    try {
      const next = (await postFeature("/api/matches", "list", { kind, cursor: page.next_cursor })) as Page<Opp>;
      setPage({ data: [...page.data, ...next.data], next_cursor: next.next_cursor });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The call failed.");
    }
  }

  if (busy) return <p className="quiet">Loading.</p>;
  return (
    <>
      {error ? <p className="error">{error}</p> : null}
      {kind === "pilot" ? <p><Link className="text-link" href="/pilots">Browse all pilots</Link></p> : null}
      {page && page.data.length === 0 && !error ? (
        <section className="panel">
          <h2>Nothing here yet</h2>
          {status?.state === "needs_fields" ? <p>Narro needs these before it can offer this kind of match.</p> : <p>Nothing fits yet.</p>}
          <Missing requirements={status?.requirements} missing={status?.missing} />
        </section>
      ) : null}
      <div className="cards">{page?.data.map((opp) => <OppCard key={opp.id} opp={opp} />)}</div>
      {page?.next_cursor ? <button className="secondary" onClick={more}>Load more</button> : null}
    </>
  );
}

export function MatchesView() {
  const [tab, setTab] = useState<TabId>("intros");
  return (
    <>
      <p className="kicker">MATCHES</p>
      <h1>Matches</h1>
      <p className="lede">What Narro offers this founder, with the reasoning it checked against company records.</p>
      <div className="toolbar">
        <div className="segment" style={{ marginLeft: 0 }}>
          {TABS.map((t) => (
            <button key={t.id} type="button" data-active={tab === t.id} onClick={() => setTab(t.id)}>{t.label}</button>
          ))}
        </div>
      </div>
      {tab === "intros" ? <Intros key="intros" /> : <Opportunities key={tab} kind={tab} />}
    </>
  );
}
