"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { postFeature } from "../feature-frame";
import { Avatar, ChipRow, ClosingSoon, DownstreamChip, FitBadge, Opp, Reasons, Requirement } from "./parts";
import type { Pair } from "./view";

const DISMISS: Record<string, [string, string][]> = {
  program: [["not_eligible", "Not eligible"], ["wrong_region", "Wrong region"], ["not_now", "Not now"], ["not_interested", "Not interested"], ["already_applied", "Already applied"]],
  service: [["have_provider", "Already have a provider"], ["not_needed", "Not needed"], ["too_expensive", "Too expensive"], ["not_now", "Not now"], ["wrong_fit", "Wrong fit"]],
  pilot: [["not_relevant", "Not relevant"], ["wrong_region", "Wrong region"], ["not_now", "Not now"], ["already_in_touch", "Already in touch"]],
};
const ASK_TYPES: [string, string][] = [["investment_conversation", "Investment conversation"], ["advice", "Advice"], ["customer_pilot", "Customer pilot"], ["partnership", "Partnership"]];

type Runner = (action: string, extra?: Record<string, unknown>) => Promise<unknown | undefined>;

function useAct(id: string, onResult: (data: unknown) => void) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");
  const run: Runner = async (action, extra = {}) => {
    setBusy(true);
    setError("");
    setDone("");
    try {
      const data = await postFeature("/api/matches", action, { id, ...extra });
      onResult(data);
      setDone("Saved. Narro answered with the updated record.");
      return data;
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The call failed.");
      return undefined;
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, done, run };
}

function Messages({ error, done }: { error: string; done: string }) {
  return (
    <>
      {error ? <p className="error">{error}</p> : null}
      {done ? <p className="ok">{done}</p> : null}
    </>
  );
}

function Requirements({ list }: { list?: Requirement[] }) {
  if (!list || list.length === 0) return <p className="quiet">Narro lists no requirements for this one.</p>;
  return (
    <ul>
      {list.map((r) => (
        <li key={r.key}>
          {r.ok ? "Done: " : "Missing: "}{r.label}
          {!r.ok && r.send ? <div className="sub">Send: {r.send}</div> : null}
        </li>
      ))}
    </ul>
  );
}

// ---- Grants and programs: three-step application ----------------------------------------------------------------

function Application({ opp, id, onResult }: { opp: Opp; id: string; onResult: (data: unknown) => void }) {
  const { busy, error, done, run } = useAct(id, onResult);
  const status = opp.downstream?.status;
  const seed = (opp.requirements ?? []).filter((r) => !r.ok && /answers/i.test(r.send ?? "")).map((r) => ({ key: r.key, label: r.label }));
  const [step, setStep] = useState(1);
  const [rows, setRows] = useState<{ key: string; label: string; value: string }[]>(
    (seed.length ? seed : [{ key: "project_summary", label: "Project summary" }]).map((s) => ({ ...s, value: "" })),
  );
  const [extraKey, setExtraKey] = useState("");
  const [consent, setConsent] = useState(false);

  const answers = (): Record<string, string> => Object.fromEntries(rows.filter((r) => r.value.trim()).map((r) => [r.key, r.value.trim()]));
  const sent = status && status !== "draft" && status !== "withdrawn";

  if (sent) {
    return (
      <>
        <p>Application status: <DownstreamChip value={opp.downstream} /></p>
        <div className="actions"><button className="secondary" disabled={busy} onClick={() => run("appWithdraw")}>Withdraw application</button></div>
        <Messages error={error} done={done} />
      </>
    );
  }
  return (
    <>
      <p className="quiet">Step {step} of 3{status ? ` · ${opp.downstream?.status_label || status}` : ""}</p>
      {step === 1 ? (
        <>
          <h3>What this application needs</h3>
          <Requirements list={opp.requirements} />
        </>
      ) : null}
      {step === 2 ? (
        <>
          <h3>Answers</h3>
          {rows.map((row, i) => (
            <div className="field" key={row.key}>
              <label htmlFor={`ans-${row.key}`}>{row.label}</label>
              <textarea id={`ans-${row.key}`} className="note" value={row.value} maxLength={4000} onChange={(e) => setRows(rows.map((r, j) => (j === i ? { ...r, value: e.target.value } : r)))} />
            </div>
          ))}
          <div className="field">
            <label htmlFor="ans-new">Add another answer (a key such as team_size)</label>
            <div style={{ display: "flex", gap: 8 }}>
              <input id="ans-new" value={extraKey} onChange={(e) => setExtraKey(e.target.value)} />
              <button type="button" className="secondary" disabled={!/^[a-z][a-z0-9_]{1,40}$/.test(extraKey) || rows.some((r) => r.key === extraKey)} onClick={() => { setRows([...rows, { key: extraKey, label: extraKey, value: "" }]); setExtraKey(""); }}>Add</button>
            </div>
          </div>
          <div className="actions"><button className="secondary" disabled={busy || Object.keys(answers()).length === 0} onClick={() => run("appSave", { answers: answers() })}>Save draft</button></div>
        </>
      ) : null}
      {step === 3 ? (
        <>
          <h3>Submit to Narro</h3>
          <label className="switch"><input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} /> I agree to share the company profile with the program.</label>
          <div className="actions"><button className="primary" disabled={busy || !consent} onClick={() => run("appSubmit", { consent })}>Submit application</button></div>
        </>
      ) : null}
      <div className="actions">
        {step > 1 ? <button className="secondary" onClick={() => setStep(step - 1)}>Back</button> : null}
        {step < 3 ? <button className="secondary" onClick={() => setStep(step + 1)}>Next</button> : null}
      </div>
      <Messages error={error} done={done} />
    </>
  );
}

// ---- Pilots: request form ---------------------------------------------------------------------------------------

function PilotForm({ opp, id, onResult }: { opp: Opp; id: string; onResult: (data: unknown) => void }) {
  const { busy, error, done, run } = useAct(id, onResult);
  const status = opp.downstream?.status;
  const [f, setF] = useState({ project_summary: "", pilot_goal: "", timeline_months: "", site_preference: "", contact_name: "", contact_email: "", budget: "" });
  const [consent, setConsent] = useState(false);
  const set = (key: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [key]: e.target.value });
  const body = (): Record<string, unknown> => ({
    project_summary: f.project_summary.trim(),
    pilot_goal: f.pilot_goal.trim(),
    timeline_months: f.timeline_months ? Number(f.timeline_months) : "",
    site_preference: f.site_preference.trim(),
    contact_name: f.contact_name.trim(),
    contact_email: f.contact_email.trim(),
    budget: f.budget ? { amount_minor: Math.round(Number(f.budget) * 100), currency: "CAD" } : "",
  });
  const sent = status && status !== "draft" && status !== "withdrawn";

  if (sent) {
    return (
      <>
        <p>Pilot request status: <DownstreamChip value={opp.downstream} /></p>
        <div className="actions"><button className="secondary" disabled={busy} onClick={() => run("pilotWithdraw")}>Withdraw request</button></div>
        <Messages error={error} done={done} />
      </>
    );
  }
  const text = (key: keyof typeof f, label: string, type = "text") => (
    <div className="field"><label htmlFor={`pr-${key}`}>{label}</label><input id={`pr-${key}`} type={type} value={f[key]} onChange={set(key)} /></div>
  );
  return (
    <>
      <p className="quiet">{status ? `Current status: ${opp.downstream?.status_label || status}` : "No request yet."}</p>
      <div className="field"><label htmlFor="pr-summary">What you want to pilot</label><textarea id="pr-summary" className="note" maxLength={1500} value={f.project_summary} onChange={set("project_summary")} /></div>
      <div className="field"><label htmlFor="pr-goal">What a good result looks like</label><textarea id="pr-goal" className="note" maxLength={600} value={f.pilot_goal} onChange={set("pilot_goal")} /></div>
      {text("timeline_months", "Timeline in months (1 to 36)", "number")}
      {text("site_preference", "Where you would like to run it")}
      {text("budget", "Budget toward the pilot, in CAD", "number")}
      {text("contact_name", "Contact name")}
      {text("contact_email", "Contact email", "email")}
      <label className="switch"><input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} /> I agree to share the company profile with the host and program.</label>
      <div className="actions">
        <button className="secondary" disabled={busy} onClick={() => run("pilotSave", body())}>Save draft</button>
        <button className="primary" disabled={busy || !consent} onClick={() => run("pilotSubmit", { ...body(), consent_share: consent })}>Submit request</button>
      </div>
      <p className="sub">Narro fills the contact from the account when it is empty. <Link className="text-link" href="/pilots">Browse all pilots</Link></p>
      <Messages error={error} done={done} />
    </>
  );
}

// ---- Services ---------------------------------------------------------------------------------------------------

function ServiceForm({ opp, id, onResult }: { opp: Opp; id: string; onResult: (data: unknown) => void }) {
  const { busy, error, done, run } = useAct(id, onResult);
  const [message, setMessage] = useState("");
  if (opp.downstream?.status) {
    return <p>Service request status: <DownstreamChip value={opp.downstream} /></p>;
  }
  return (
    <>
      <div className="field"><label htmlFor="svc-msg">What you need (20 to 1500 characters)</label><textarea id="svc-msg" className="note" minLength={20} maxLength={1500} value={message} onChange={(e) => setMessage(e.target.value)} /></div>
      <div className="actions"><button className="primary" disabled={busy || message.trim().length < 20} onClick={() => run("service", { message: message.trim() })}>{opp.action?.label || "Contact provider"}</button></div>
      <Messages error={error} done={done} />
    </>
  );
}

// ---- Dismiss ----------------------------------------------------------------------------------------------------

function Dismiss({ opp, id, onResult }: { opp: Opp; id: string; onResult: (data: unknown) => void }) {
  const { busy, error, done, run } = useAct(id, onResult);
  const reasons = DISMISS[opp.kind] ?? [];
  const [reason, setReason] = useState("");
  if (reasons.length === 0 || opp.state === "dismissed") return opp.state === "dismissed" ? <p className="quiet">Dismissed.</p> : null;
  return (
    <>
      <p className="section-label">PASS ON THIS</p>
      <div style={{ display: "flex", gap: 8, alignItems: "flex-end" }}>
        <div className="field" style={{ minWidth: 220 }}>
          <label htmlFor="dismiss-reason">Reason</label>
          <select id="dismiss-reason" value={reason} onChange={(e) => setReason(e.target.value)}>
            <option value="">Choose a reason</option>
            {reasons.map(([code, label]) => <option key={code} value={code}>{label}</option>)}
          </select>
        </div>
        <button className="secondary" disabled={busy || !reason} onClick={() => run("dismiss", { reason })}>Dismiss</button>
      </div>
      <Messages error={error} done={done} />
    </>
  );
}

// ---- Pair intro -------------------------------------------------------------------------------------------------

function PairDetail({ pair }: { pair: Pair }) {
  const [slot, setSlot] = useState("");
  const [askType, setAskType] = useState(ASK_TYPES[0][0]);
  const [message, setMessage] = useState("");
  const [deck, setDeck] = useState("");
  const [intro, setIntro] = useState<{ id?: string; status?: string; status_label?: string } | null>(null);
  const { busy, error, done, run } = useAct(pair.id, (data) => setIntro(data as { id?: string; status?: string; status_label?: string }));
  const target = (pair.matches ?? []).find((m) => m.slot === slot);
  return (
    <>
      <h2>{pair.subject?.text || "Introduction pair"}</h2>
      {pair.subject?.fit_line ? <p className="quiet">{pair.subject.fit_line}</p> : null}
      <div className="columns">
        {(pair.matches ?? []).map((m) => (
          <section key={m.slot} className="panel">
            <b>{m.name}</b>
            <div className="sub">{[m.kind_label, m.firm_name].filter(Boolean).join(" · ")}</div>
            <div className="badges" style={{ marginTop: 6 }}><FitBadge fit={m.fit} />{m.intro ? <span className="status-chip">{m.intro.status_label || m.intro.status}</span> : null}</div>
            {m.why ? <p>{m.why}</p> : null}
            <Reasons reasons={m.reasons} gaps={m.gaps} />
            {m.intro ? null : <div className="actions"><button className="secondary" onClick={() => setSlot(m.slot)}>Request an introduction</button></div>}
          </section>
        ))}
      </div>
      {target ? (
        <section className="panel" style={{ marginTop: 16 }}>
          <h3>Request an introduction to {target.name}</h3>
          <div className="field"><label htmlFor="ask-type">What you want</label>
            <select id="ask-type" value={askType} onChange={(e) => setAskType(e.target.value)}>{ASK_TYPES.map(([code, label]) => <option key={code} value={code}>{label}</option>)}</select></div>
          <div className="field"><label htmlFor="ask-msg">Your note (20 to 1500 characters)</label><textarea id="ask-msg" className="note" minLength={20} maxLength={1500} value={message} onChange={(e) => setMessage(e.target.value)} /></div>
          <div className="field"><label htmlFor="ask-deck">Deck link (optional, https)</label><input id="ask-deck" type="url" value={deck} onChange={(e) => setDeck(e.target.value)} placeholder="https://" /></div>
          <div className="actions">
            <button className="primary" disabled={busy || message.trim().length < 20} onClick={() => run("pairIntro", { slot: target.slot, ask_type: askType, message: message.trim(), attachments: deck.trim() ? [{ kind: "link", url: deck.trim(), label: "Deck" }] : [] })}>Send request</button>
            <button className="secondary" onClick={() => setSlot("")}>Cancel</button>
          </div>
          <Messages error={error} done={done} />
        </section>
      ) : null}
      {intro ? <p className="ok">Intro request {intro.status_label || intro.status}{intro.id ? ` (${intro.id})` : ""}. Follow it on the Statuses screen.</p> : null}
    </>
  );
}

// ---- Screen -----------------------------------------------------------------------------------------------------

export function MatchDetail({ id }: { id: string }) {
  const [item, setItem] = useState<{ type: "pair"; data: Pair } | { type: "opportunity"; data: Opp } | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let live = true;
    (async () => {
      try {
        const got = (await postFeature("/api/matches", "get", { id })) as { type: "pair"; data: Pair } | { type: "opportunity"; data: Opp };
        if (!live) return;
        setItem(got);
        // Looking at it is reported to Narro once, only while it is still just offered.
        if (got.type === "opportunity" && got.data.state === "offered") {
          await postFeature("/api/matches", "seen", { id }).catch(() => undefined);
        }
      } catch (cause) {
        if (live) setError(cause instanceof Error ? cause.message : "The call failed.");
      }
    })();
    return () => {
      live = false;
    };
  }, [id]);

  const update = (data: unknown) => {
    // An act answers the opportunity with its downstream status; keep the requirements the detail read gave us.
    setItem((prev) => (prev && prev.type === "opportunity" ? { type: "opportunity", data: { ...prev.data, ...(data as Opp) } } : prev));
  };

  return (
    <>
      <p className="kicker">MATCHES</p>
      <p><Link className="text-link" href="/matches">Back to matches</Link></p>
      {error ? <p className="error">{error}</p> : null}
      {!item && !error ? <p className="quiet">Loading.</p> : null}
      {item?.type === "pair" ? <PairDetail pair={item.data} /> : null}
      {item?.type === "opportunity" ? <OpportunityDetail opp={item.data} onResult={update} /> : null}
    </>
  );
}

function OpportunityDetail({ opp, onResult }: { opp: Opp; onResult: (data: unknown) => void }) {
  return (
    <section className="panel">
      <div style={{ display: "flex", gap: 16, alignItems: "flex-start" }}>
        <Avatar url={opp.image_url} initials={opp.initials} name={opp.name} />
        <div style={{ flex: 1 }}>
          <h1 style={{ marginTop: 0 }}>{opp.name}</h1>
          <div className="badges" style={{ flexWrap: "wrap" }}>
            <FitBadge fit={opp.fit} />
            <ClosingSoon tier={opp.tier} />
            <span className="status-chip">{opp.state}</span>
            <DownstreamChip value={opp.downstream} />
          </div>
          {opp.why ? <p>{opp.why}</p> : null}
          <ChipRow chips={opp.chips} deadline={opp.deadline_at} />
        </div>
      </div>
      <Reasons reasons={opp.reasons} gaps={opp.gaps} />
      <p className="section-label">{opp.kind === "program" ? "APPLICATION" : opp.kind === "pilot" ? "PILOT REQUEST" : "SERVICE REQUEST"}</p>
      {opp.kind === "program" ? <Application opp={opp} id={opp.id} onResult={onResult} /> : null}
      {opp.kind === "pilot" ? <PilotForm opp={opp} id={opp.id} onResult={onResult} /> : null}
      {opp.kind === "service" ? <ServiceForm opp={opp} id={opp.id} onResult={onResult} /> : null}
      <Dismiss opp={opp} id={opp.id} onResult={onResult} />
    </section>
  );
}
