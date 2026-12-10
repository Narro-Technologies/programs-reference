"use client";

import { useEffect, useState } from "react";
import { postFeature } from "../feature-frame";
import { Avatar, dateText, FitBadge, Reasons, Requirement } from "../matches/parts";

type Money = { amount_minor: number; currency: string };
type PilotItem = {
  ref: string;
  name: string;
  host?: { name?: string; type?: string; url?: string };
  summary?: string;
  description?: string;
  sectors?: string[];
  use_cases?: string[];
  eligibility?: string[];
  benefits?: string[];
  sites?: string[];
  location?: string;
  region?: string;
  duration_months?: number;
  trl_min?: number;
  trl_max?: number;
  intake_status?: string;
  closes_at?: string;
  funding_max?: Money;
  image_url?: string;
  initials?: string;
  qualified?: boolean;
  fit?: { band?: string; score?: number };
  reasons?: { text: string; evidence?: string[] }[];
  gaps?: string[];
  requirements?: Requirement[];
  request?: { id?: string; status?: string; status_label?: string };
};
type PilotRequest = {
  id: string;
  pilot_ref: string;
  pilot_name?: string;
  host_name?: string;
  status: string;
  status_label?: string;
  answers?: Record<string, unknown>;
  missing?: string[];
  version?: number;
  updated_at?: string;
  submitted_at?: string;
};
type Page<T> = { data: T[]; next_cursor?: string | null };
type Tab = "qualified" | "open" | "requests";
type Selected = { type: "pilot"; ref: string } | { type: "request"; id: string } | null;

function money(m?: Money): string {
  return m ? `${(m.amount_minor / 100).toLocaleString("en-US")} ${m.currency}` : "";
}

function List({ items }: { items: string[] | undefined }) {
  return items && items.length ? <ul>{items.map((x, i) => <li key={i}>{x}</li>)}</ul> : <p className="quiet">None listed.</p>;
}

function PilotCard({ pilot, onOpen }: { pilot: PilotItem; onOpen: () => void }) {
  return (
    <article className="panel">
      <div style={{ display: "flex", gap: 16 }}>
        <Avatar url={pilot.image_url} initials={pilot.initials} name={pilot.name} />
        <div style={{ flex: 1 }}>
          <h2>{pilot.name}</h2>
          <div className="sub">{[pilot.host?.name, pilot.location].filter(Boolean).join(" · ")}</div>
          <div className="badges" style={{ flexWrap: "wrap", marginTop: 8 }}>
            <FitBadge fit={pilot.fit} />
            {pilot.intake_status ? <span className="status-chip">Intake: {pilot.intake_status}</span> : null}
            {pilot.closes_at ? <span className="status-chip">Closes: {dateText(pilot.closes_at)}</span> : null}
            {pilot.request?.status ? <span className="status-chip">Request: {pilot.request.status_label || pilot.request.status}</span> : null}
          </div>
          {pilot.summary ? <p>{pilot.summary}</p> : null}
        </div>
      </div>
      <Reasons reasons={pilot.reasons} gaps={pilot.gaps} />
      <div className="actions"><button className="secondary" onClick={onOpen}>View pilot</button></div>
    </article>
  );
}

function RequestEditor({ request, onChange }: { request: PilotRequest; onChange: (next: PilotRequest) => void }) {
  const a = request.answers ?? {};
  const str = (k: string) => (a[k] === undefined || a[k] === null ? "" : String(a[k]));
  const budget = a.budget as Money | undefined;
  const [f, setF] = useState({
    project_summary: str("project_summary"),
    pilot_goal: str("pilot_goal"),
    timeline_months: str("timeline_months"),
    site_preference: str("site_preference"),
    contact_name: str("contact_name"),
    contact_email: str("contact_email"),
    budget: budget ? String(budget.amount_minor / 100) : "",
  });
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const locked = request.status !== "draft";
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const body = (): Record<string, unknown> => ({
    id: request.id,
    project_summary: f.project_summary.trim(),
    pilot_goal: f.pilot_goal.trim(),
    timeline_months: f.timeline_months ? Number(f.timeline_months) : "",
    site_preference: f.site_preference.trim(),
    contact_name: f.contact_name.trim(),
    contact_email: f.contact_email.trim(),
    budget: f.budget ? { amount_minor: Math.round(Number(f.budget) * 100), currency: "CAD" } : "",
    version: request.version,
  });
  async function act(action: string, extra: Record<string, unknown>) {
    setBusy(true);
    setError("");
    try {
      onChange((await postFeature("/api/pilots", action, extra)) as PilotRequest);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The call failed.");
    } finally {
      setBusy(false);
    }
  }
  const field = (k: keyof typeof f, label: string, type = "text") => (
    <div className="field"><label htmlFor={`req-${k}`}>{label}</label><input id={`req-${k}`} type={type} value={f[k]} disabled={locked} onChange={set(k)} /></div>
  );
  return (
    <>
      <div className="badges" style={{ flexWrap: "wrap" }}>
        <span className="status-chip">{request.status_label || request.status}</span>
        {request.version !== undefined ? <span className="status-chip">Version {request.version}</span> : null}
      </div>
      {request.missing && request.missing.length ? <p className="quiet">Still needed to submit: {request.missing.join(", ")}.</p> : null}
      <div className="field"><label htmlFor="req-summary">What you want to pilot</label><textarea id="req-summary" className="note" maxLength={1500} disabled={locked} value={f.project_summary} onChange={set("project_summary")} /></div>
      <div className="field"><label htmlFor="req-goal">What a good result looks like</label><textarea id="req-goal" className="note" maxLength={600} disabled={locked} value={f.pilot_goal} onChange={set("pilot_goal")} /></div>
      {field("timeline_months", "Timeline in months (1 to 36)", "number")}
      {field("site_preference", "Where you would like to run it")}
      {field("budget", "Budget toward the pilot, in CAD", "number")}
      {field("contact_name", "Contact name")}
      {field("contact_email", "Contact email", "email")}
      {!locked ? <label className="switch"><input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} /> I agree to share the company profile with the host and program.</label> : null}
      <div className="actions">
        {!locked ? <button className="secondary" disabled={busy} onClick={() => act("update", body())}>Save draft</button> : null}
        {!locked ? <button className="primary" disabled={busy || !consent} onClick={() => act("submit", { ...body(), consent_share: consent })}>Submit request</button> : null}
        {request.status !== "withdrawn" && request.status !== "accepted" && request.status !== "declined" ? <button className="secondary" disabled={busy} onClick={() => act("withdraw", { id: request.id })}>Withdraw request</button> : null}
      </div>
      {error ? <p className="error">{error}</p> : null}
    </>
  );
}

function PilotDetail({ refId, onRequest }: { refId: string; onRequest: (id: string) => void }) {
  const [pilot, setPilot] = useState<PilotItem | null>(null);
  const [summary, setSummary] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    postFeature("/api/pilots", "get", { ref: refId }).then((d) => setPilot(d as PilotItem)).catch((c) => setError(c instanceof Error ? c.message : "The call failed."));
  }, [refId]);
  async function start() {
    setBusy(true);
    setError("");
    try {
      const made = (await postFeature("/api/pilots", "start", { ref: refId, project_summary: summary.trim() })) as PilotRequest;
      onRequest(made.id);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The call failed.");
    } finally {
      setBusy(false);
    }
  }
  if (error && !pilot) return <p className="error">{error}</p>;
  if (!pilot) return <p className="quiet">Loading.</p>;
  return (
    <section className="panel">
      <div style={{ display: "flex", gap: 16 }}>
        <Avatar url={pilot.image_url} initials={pilot.initials} name={pilot.name} />
        <div>
          <h2>{pilot.name}</h2>
          <div className="sub">{[pilot.host?.name, pilot.host?.type].filter(Boolean).join(" · ")}</div>
          <div className="badges" style={{ flexWrap: "wrap", marginTop: 8 }}>
            <FitBadge fit={pilot.fit} />
            {pilot.qualified !== undefined ? <span className="status-chip">{pilot.qualified ? "Qualified" : "Not qualified"}</span> : null}
            {pilot.intake_status ? <span className="status-chip">Intake: {pilot.intake_status}</span> : null}
            {pilot.closes_at ? <span className="status-chip">Closes: {dateText(pilot.closes_at)}</span> : null}
          </div>
        </div>
      </div>
      <p>{pilot.description || pilot.summary}</p>
      <div className="profile-grid">
        <div><small>Place</small>{[pilot.location, pilot.region].filter(Boolean).join(", ") || "Not stated"}</div>
        <div><small>Duration</small>{pilot.duration_months ? `${pilot.duration_months} months` : "Not stated"}</div>
        <div><small>Technology readiness</small>{pilot.trl_min !== undefined || pilot.trl_max !== undefined ? `${pilot.trl_min ?? "?"} to ${pilot.trl_max ?? "?"}` : "Not stated"}</div>
        <div><small>Funding, as stated</small>{money(pilot.funding_max) || "Not stated"}</div>
      </div>
      <p className="section-label">SECTORS</p><List items={pilot.sectors} />
      <p className="section-label">ELIGIBILITY</p><List items={pilot.eligibility} />
      <p className="section-label">BENEFITS</p><List items={pilot.benefits} />
      {pilot.sites && pilot.sites.length ? (<><p className="section-label">SITES</p><List items={pilot.sites} /></>) : null}
      <Reasons reasons={pilot.reasons} gaps={pilot.gaps} />
      <p className="section-label">WHAT A REQUEST NEEDS</p>
      {pilot.requirements && pilot.requirements.length ? (
        <ul>{pilot.requirements.map((r) => <li key={r.key}>{r.ok ? "Done: " : "Missing: "}{r.label}{!r.ok && r.send ? <div className="sub">Send: {r.send}</div> : null}</li>)}</ul>
      ) : <p className="quiet">Narro lists no requirements.</p>}
      {pilot.request?.id ? (
        <div className="actions"><button className="secondary" onClick={() => onRequest(pilot.request?.id ?? "")}>Open my request ({pilot.request.status_label || pilot.request.status})</button></div>
      ) : (
        <>
          <div className="field"><label htmlFor="start-summary">What you want to pilot (optional now)</label><textarea id="start-summary" className="note" maxLength={1500} value={summary} onChange={(e) => setSummary(e.target.value)} /></div>
          <div className="actions"><button className="primary" disabled={busy} onClick={start}>Start a request</button></div>
        </>
      )}
      {error ? <p className="error">{error}</p> : null}
    </section>
  );
}

function RequestDetail({ id }: { id: string }) {
  const [request, setRequest] = useState<PilotRequest | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    postFeature("/api/pilots", "request", { id }).then((d) => setRequest(d as PilotRequest)).catch((c) => setError(c instanceof Error ? c.message : "The call failed."));
  }, [id]);
  if (error && !request) return <p className="error">{error}</p>;
  if (!request) return <p className="quiet">Loading.</p>;
  return (
    <section className="panel">
      <h2>{request.pilot_name || "Pilot request"}</h2>
      <div className="sub">{request.host_name}</div>
      <RequestEditor key={request.version} request={request} onChange={setRequest} />
    </section>
  );
}

function PilotList({ scope, onOpen }: { scope: "qualified" | "open"; onOpen: (ref: string) => void }) {
  const [page, setPage] = useState<Page<PilotItem> | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    postFeature("/api/pilots", "list", { scope }).then((d) => setPage(d as Page<PilotItem>)).catch((c) => setError(c instanceof Error ? c.message : "The call failed."));
  }, [scope]);
  async function more() {
    if (!page?.next_cursor) return;
    try {
      const next = (await postFeature("/api/pilots", "list", { scope, cursor: page.next_cursor })) as Page<PilotItem>;
      setPage({ data: [...page.data, ...next.data], next_cursor: next.next_cursor });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The call failed.");
    }
  }
  if (!page && !error) return <p className="quiet">Loading pilots.</p>;
  return (
    <>
      {error ? <p className="error">{error}</p> : null}
      {page && page.data.length === 0 ? <section className="panel"><h2>No pilots here</h2><p>{scope === "qualified" ? "No pilot fits this company yet." : "No pilot is taking requests right now."}</p></section> : null}
      <div className="cards">{page?.data.map((p) => <PilotCard key={p.ref} pilot={p} onOpen={() => onOpen(p.ref)} />)}</div>
      {page?.next_cursor ? <button className="secondary" onClick={more}>Load more</button> : null}
    </>
  );
}

function MyRequests({ onOpen }: { onOpen: (id: string) => void }) {
  const [page, setPage] = useState<Page<PilotRequest> | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    postFeature("/api/pilots", "requests").then((d) => setPage(d as Page<PilotRequest>)).catch((c) => setError(c instanceof Error ? c.message : "The call failed."));
  }, []);
  async function more() {
    if (!page?.next_cursor) return;
    try {
      const next = (await postFeature("/api/pilots", "requests", { cursor: page.next_cursor })) as Page<PilotRequest>;
      setPage({ data: [...page.data, ...next.data], next_cursor: next.next_cursor });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The call failed.");
    }
  }
  if (!page && !error) return <p className="quiet">Loading requests.</p>;
  return (
    <>
      {error ? <p className="error">{error}</p> : null}
      {page && page.data.length === 0 ? <section className="panel"><h2>No pilot requests yet</h2><p>Start one from a pilot.</p></section> : null}
      <div className="table-scroll">
        {page && page.data.length ? (
          <table>
            <thead><tr><th>Pilot</th><th>Host</th><th>Status</th><th>Updated</th><th /></tr></thead>
            <tbody>
              {page.data.map((r) => (
                <tr key={r.id}>
                  <td>{r.pilot_name}</td>
                  <td>{r.host_name}</td>
                  <td><span className="status-chip">{r.status_label || r.status}</span></td>
                  <td>{dateText(r.updated_at)}</td>
                  <td><button className="text-link" onClick={() => onOpen(r.id)}>Open</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : null}
      </div>
      {page?.next_cursor ? <button className="secondary" onClick={more}>Load more</button> : null}
    </>
  );
}

export function PilotsView() {
  const [tab, setTab] = useState<Tab>("qualified");
  const [selected, setSelected] = useState<Selected>(null);
  const tabs: [Tab, string][] = [["qualified", "Qualified pilots"], ["open", "Open pilots"], ["requests", "My pilot requests"]];
  return (
    <>
      <p className="kicker">PILOTS</p>
      <h1>Pilots</h1>
      <p className="lede">Pilots this company qualifies for, every pilot taking requests, and the requests this founder has made.</p>
      {selected ? (
        <>
          <p><button className="text-link" onClick={() => setSelected(null)}>Back to the list</button></p>
          {selected.type === "pilot" ? <PilotDetail refId={selected.ref} onRequest={(id) => setSelected({ type: "request", id })} /> : <RequestDetail id={selected.id} />}
        </>
      ) : (
        <>
          <div className="toolbar">
            <div className="segment" style={{ marginLeft: 0 }}>
              {tabs.map(([id, label]) => <button key={id} type="button" data-active={tab === id} onClick={() => setTab(id)}>{label}</button>)}
            </div>
          </div>
          {tab === "requests" ? <MyRequests onOpen={(id) => setSelected({ type: "request", id })} /> : <PilotList key={tab} scope={tab} onOpen={(ref) => setSelected({ type: "pilot", ref })} />}
        </>
      )}
    </>
  );
}
