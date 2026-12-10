"use client";

import { useCallback, useEffect, useState } from "react";
import { postFeature } from "@/features/feature-frame";

type Obj = Record<string, unknown>;
type NotReady = { message: string; hint: string | null; request_id: string | null; missing: Obj[] };

const str = (v: unknown): string => (v == null ? "" : String(v));
const arr = (v: unknown): Obj[] => (Array.isArray(v) ? (v as Obj[]) : []);
const obj = (v: unknown): Obj => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {});
const money = (v: unknown, currency?: unknown): string => (typeof v === "number" ? `${v.toLocaleString("en-US")}${currency ? ` ${str(currency)}` : ""}` : "");

const GRID: React.CSSProperties = { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))", gap: 12, alignItems: "end", marginTop: 8 };
const ROUND_TYPES = ["pre_seed", "seed", "series_a", "series_b", "series_c", "bridge", "venture", "debt", "other"];
const INSTRUMENTS = ["safe_post_money", "safe_pre_money", "convertible_note", "priced_equity", "debt", "other"];
const REQUEST_KINDS = ["introduction", "follow_up", "documents", "data_room", "capital_call", "close", "investor_update", "targets", "diligence", "help"];
const STAGES = ["target", "intro", "met", "diligence", "soft", "committed", "signed", "funded", "passed"];
const NUMBER_FIELDS: [string, string][] = [
  ["target_amount", "Target amount"], ["valuation", "Valuation"], ["valuation_cap", "Valuation cap"], ["discount_pct", "Discount %"], ["interest_pct", "Interest %"],
  ["maturity_months", "Maturity (months)"], ["price_per_share", "Price per share"], ["option_pool_pct", "Option pool %"], ["min_cheque", "Minimum cheque"], ["max_cheque", "Maximum cheque"],
];
const TEXT_FIELDS: [string, string][] = [["lead_investor", "Lead investor (text)"], ["target_close", "Target close (YYYY-MM-DD)"], ["notes", "Notes"]];

/** The terms form: used to create a draft and to change a round. Values are strings in the form; the server sends numbers. */
function TermsForm({ initial, submit, label, draft }: { initial: Obj; submit: (values: Obj) => Promise<void>; label: string; draft?: boolean }) {
  const [values, setValues] = useState<Obj>(() => ({ ...initial }));
  const [busy, setBusy] = useState(false);
  const set = (key: string, value: unknown) => setValues((current) => ({ ...current, [key]: value }));
  async function go() {
    setBusy(true);
    try {
      const out: Obj = {};
      for (const [key, value] of Object.entries(values)) if (str(value) !== str(initial[key])) out[key] = value;
      if (!draft) await submit(out);
      else await submit({ ...values, draft: true });
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="actions" style={GRID}>
      <label className="field">Name<input value={str(values.name)} onChange={(e) => set("name", e.target.value)} /></label>
      <label className="field">Currency<input maxLength={3} value={str(values.currency)} onChange={(e) => set("currency", e.target.value.toUpperCase())} /></label>
      <label className="field">Round type
        <select value={str(values.round_type)} onChange={(e) => set("round_type", e.target.value)}>
          <option value="">Default from the company stage</option>
          {ROUND_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
        </select>
      </label>
      <label className="field">Instrument
        <select value={str(values.instrument)} onChange={(e) => set("instrument", e.target.value)}>
          <option value="">Not set</option>
          {INSTRUMENTS.map((t) => <option key={t} value={t}>{t}</option>)}
        </select>
      </label>
      {NUMBER_FIELDS.map(([key, text]) => (
        <label className="field" key={key}>{text}<input type="number" min={0} value={str(values[key])} onChange={(e) => set(key, e.target.value)} /></label>
      ))}
      {TEXT_FIELDS.map(([key, text]) => (
        <label className="field" key={key}>{text}<input value={str(values[key])} onChange={(e) => set(key, e.target.value)} /></label>
      ))}
      <label className="field"><span><input type="checkbox" checked={values.mfn === true} onChange={(e) => set("mfn", e.target.checked)} /> MFN</span></label>
      <label className="field"><span><input type="checkbox" checked={values.pro_rata === true} onChange={(e) => set("pro_rata", e.target.checked)} /> Pro rata</span></label>
      <button type="button" className="primary" disabled={busy} onClick={go}>{busy ? "Working..." : label}</button>
    </div>
  );
}

function NotReadyPanel({ notReady }: { notReady: NotReady }) {
  return (
    <div className="note">
      <p><strong>Not ready to open.</strong> {notReady.message}{notReady.hint ? ` Next: ${notReady.hint}` : ""}{notReady.request_id ? ` Request ${notReady.request_id}.` : ""}</p>
      <ul>
        {notReady.missing.map((m, i) => {
          const send = m.send;
          const call = typeof send === "string" ? send : send && typeof send === "object" ? `${str(obj(send).method)} ${str(obj(send).path)}${obj(send).field ? ` (field ${str(obj(send).field)})` : ""}` : "";
          return (
            <li key={str(m.key) || i}>
              <strong>{str(m.label) || str(m.key)}</strong>{m.why ? `: ${str(m.why)}` : ""}{call ? <> Send with <code>{call}</code></> : null}
            </li>
          );
        })}
      </ul>
      <p>Send the missing items from the Company profile and Documents screens, then open the round again.</p>
    </div>
  );
}

export function RoundView() {
  const [rounds, setRounds] = useState<Obj[]>([]);
  const [selected, setSelected] = useState<Obj | null>(null);
  const [notReady, setNotReady] = useState<NotReady | null>(null);
  const [error, setError] = useState("");
  const [tab, setTab] = useState<"terms" | "pulse" | "workspace" | "money" | "requests">("terms");
  const [creating, setCreating] = useState(false);

  const run = useCallback(async (action: string, extra: Obj = {}) => {
    setError("");
    try {
      return await postFeature("/api/round", action, extra);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The call failed.");
      return undefined;
    }
  }, []);

  const refresh = useCallback(async () => {
    const data = obj(await run("list"));
    setRounds(arr(data.data));
  }, [run]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  /** An answer that is a round replaces the selection; a not-ready answer shows what is missing. */
  function accept(answer: unknown) {
    const body = obj(answer);
    if (body.not_ready) {
      setNotReady({ message: str(body.message), hint: body.hint ? str(body.hint) : null, request_id: body.request_id ? str(body.request_id) : null, missing: arr(body.missing) });
      return false;
    }
    setNotReady(null);
    if (body.id) setSelected(body);
    void refresh();
    return true;
  }

  async function lifecycle(action: string, extra: Obj = {}) {
    if (!selected) return;
    const answer = await run(action, { id: selected.id, ...extra });
    if (answer !== undefined) accept(answer);
  }

  async function open(id: string) {
    setNotReady(null);
    setCreating(false);
    const answer = await run("get", { id });
    if (answer !== undefined) setSelected(obj(answer));
  }

  const id = str(selected?.id);
  const phase = str(selected?.phase);

  return (
    <>
      <p className="kicker">Screen 4</p>
      <h1>Round</h1>
      <p className="lede">Create a draft round, fix what is missing, open it, then run it: terms, workspace, money records and requests to Narro.</p>
      {error ? <p className="error">{error}</p> : null}
      <div className="columns">
        <section className="panel">
          <h2>Rounds</h2>
          {rounds.length === 0 ? <p className="note">No rounds yet.</p> : (
            <div className="table-scroll">
              <table>
                <thead><tr><th>Name</th><th>Phase</th><th>Target</th></tr></thead>
                <tbody>
                  {rounds.map((r) => (
                    <tr key={str(r.id)}>
                      <td><button type="button" className="text-link" onClick={() => open(str(r.id))}>{str(r.name)}</button></td>
                      <td><span className="status-chip">{str(r.phase) || str(r.status)}</span></td>
                      <td>{money(r.target_amount, r.currency)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p><button type="button" className="secondary" onClick={() => { setCreating(true); setSelected(null); setNotReady(null); }}>New draft round</button></p>
        </section>
        <section className="panel">
          {creating ? (
            <>
              <h2>New draft round</h2>
              <p className="note">A draft is created with draft: true. Nothing is checked until you open it.</p>
              <TermsForm label="Create draft" draft initial={{ name: "Seed (sample)", currency: "USD", target_amount: "1500000" }} submit={async (values) => {
                const answer = await run("start", values);
                if (answer !== undefined && accept(answer)) setCreating(false);
              }} />
            </>
          ) : selected ? (
            <>
              <h2>{str(selected.name)}</h2>
              <div className="meta-row">
                <span className="status-chip">{phase || str(selected.status)}</span>
                {selected.main ? <span className="badge">main</span> : null}
                <span>{str(selected.round_type)}</span>
                <span>Target {money(selected.target_amount, selected.currency)}</span>
                <span>Raised {money(selected.raised_amount, selected.currency)}</span>
                <span>Version {str(selected.version)}</span>
              </div>
              <div className="actions">
                {phase === "draft" ? <button type="button" className="primary" onClick={() => lifecycle("activate")}>Open round</button> : null}
                {phase === "active" ? <button type="button" className="secondary" onClick={() => lifecycle("pause")}>Pause</button> : null}
                {phase === "paused" ? <button type="button" className="secondary" onClick={() => lifecycle("resume")}>Resume</button> : null}
                {phase === "active" ? <button type="button" className="secondary" onClick={() => lifecycle("complete")}>Mark completed</button> : null}
                {phase === "active" && !selected.main ? <button type="button" className="secondary" onClick={() => lifecycle("make_main")}>Make main round</button> : null}
                {phase !== "completed" && phase !== "cancelled" ? (
                  <>
                    <button type="button" className="secondary" onClick={() => lifecycle("end", { reason: "stopped" })}>End: stopped</button>
                    <button type="button" className="secondary" onClick={() => lifecycle("end", { reason: "filled" })}>End: filled</button>
                  </>
                ) : null}
              </div>
              {notReady ? <NotReadyPanel notReady={notReady} /> : null}
              <div className="segment">
                {(["terms", "pulse", "workspace", "money", "requests"] as const).map((t) => (
                  <button type="button" key={t} data-active={tab === t} onClick={() => setTab(t)}>{t === "money" ? "Money records" : t[0].toUpperCase() + t.slice(1)}</button>
                ))}
              </div>
              {tab === "terms" ? (
                <>
                  <p className="note">Changing terms sends If-Match with the version you last read ({str(selected.version)}).</p>
                  <TermsForm key={`${id}-${str(selected.version)}`} label="Save terms" initial={selected} submit={async (values) => {
                    if (Object.keys(values).length === 0) return;
                    const answer = await run("change", { id, if_match: str(selected.version), ...values });
                    if (answer !== undefined) accept(answer);
                  }} />
                </>
              ) : null}
              {tab === "pulse" ? <Pulse id={id} run={run} /> : null}
              {tab === "workspace" ? <Workspace id={id} run={run} /> : null}
              {tab === "money" ? <Money id={id} currency={str(selected.currency)} run={run} /> : null}
              {tab === "requests" ? <Requests id={id} run={run} /> : null}
            </>
          ) : (
            <>
              <h2>No round selected</h2>
              <p className="note">Pick a round, or create a draft.</p>
              {notReady ? <NotReadyPanel notReady={notReady} /> : null}
            </>
          )}
        </section>
      </div>
    </>
  );
}

type Run = (action: string, extra?: Obj) => Promise<unknown>;

function Pulse({ id, run }: { id: string; run: Run }) {
  const [pulse, setPulse] = useState<Obj | null>(null);
  useEffect(() => {
    void run("pulse", { id }).then((a) => a !== undefined && setPulse(obj(a)));
  }, [id, run]);
  if (!pulse) return <p className="note">Loading the pulse...</p>;
  const figures = obj(pulse.figures);
  return (
    <>
      <div className="stats">
        {Object.entries(figures).map(([key, value]) => <div className="stat" key={key}><span>{key.replace(/_/g, " ")}</span><strong>{str(value)}</strong></div>)}
      </div>
      {arr(pulse.items).map((item) => <p className="note" key={str(item.id)}><strong>{str(item.title)}</strong> {str(item.why)}</p>)}
      <p className="note">As of {str(pulse.as_of)}. Read only.</p>
    </>
  );
}

function Workspace({ id, run }: { id: string; run: Run }) {
  const [ws, setWs] = useState<Obj | null>(null);
  const [minimum, setMinimum] = useState("");
  const [pos, setPos] = useState({ name: "", stage: "soft", soft_amount: "" });
  const load = useCallback(async () => {
    const answer = await run("workspace", { id });
    if (answer !== undefined) {
      const body = obj(answer);
      setWs(body);
      setMinimum(str(body.minimum_close));
    }
  }, [id, run]);
  useEffect(() => {
    void load();
  }, [load]);
  if (!ws) return <p className="note">Loading the workspace...</p>;
  const save = async (patch: Obj) => {
    const answer = await run("update_workspace", { id, if_match: str(ws.version), ...patch });
    if (answer !== undefined) setWs(obj(answer));
  };
  const positions = arr(ws.positions);
  const rules = arr(ws.rules);
  return (
    <>
      <p className="note">Workspace version {str(ws.version)} is sent as If-Match. A list you send replaces that whole list.</p>
      <label className="field">Minimum close
        <input type="number" min={0} value={minimum} onChange={(e) => setMinimum(e.target.value)} />
      </label>
      <button type="button" className="secondary" onClick={() => save({ minimum_close: minimum })}>Save minimum close</button>
      <h3>Positions</h3>
      <Table rows={positions} cols={["name", "stage", "soft_amount", "committed_amount", "data_room", "documents"]} />
      <div className="actions" style={GRID}>
        <label className="field">Investor name (typed)<input value={pos.name} onChange={(e) => setPos({ ...pos, name: e.target.value })} /></label>
        <label className="field">Stage<select value={pos.stage} onChange={(e) => setPos({ ...pos, stage: e.target.value })}>{STAGES.map((s) => <option key={s}>{s}</option>)}</select></label>
        <label className="field">Soft amount<input type="number" min={0} value={pos.soft_amount} onChange={(e) => setPos({ ...pos, soft_amount: e.target.value })} /></label>
        <button type="button" className="secondary" disabled={!pos.name.trim()} onClick={async () => {
          const added: Obj = { id: `p${Date.now().toString(36)}`, name: pos.name.trim(), stage: pos.stage };
          if (pos.soft_amount !== "") added.soft_amount = Number(pos.soft_amount);
          await save({ positions: [...positions, added] });
          setPos({ name: "", stage: "soft", soft_amount: "" });
        }}>Add position</button>
      </div>
      <h3>Closings</h3>
      <Table rows={arr(ws.closings)} cols={["name", "status", "target", "date"]} />
      <h3>Tranches</h3>
      <Table rows={arr(ws.tranches)} cols={["investor_name", "amount", "due", "milestone", "status"]} />
      <h3>Allocations</h3>
      <Table rows={arr(ws.allocations)} cols={["label", "kind", "amount"]} />
      <h3>Rules</h3>
      <div className="actions">
        {rules.map((r) => (
          <label key={str(r.id)}><input type="checkbox" checked={r.on === true} onChange={(e) => save({ rules: rules.map((x) => (x.id === r.id ? { ...x, on: e.target.checked } : x)) })} /> {str(r.id)}</label>
        ))}
      </div>
    </>
  );
}

function Table({ rows, cols }: { rows: Obj[]; cols: string[] }) {
  if (rows.length === 0) return <p className="note">None yet.</p>;
  return (
    <div className="table-scroll">
      <table>
        <thead><tr>{cols.map((c) => <th key={c}>{c.replace(/_/g, " ")}</th>)}</tr></thead>
        <tbody>{rows.map((r, i) => <tr key={str(r.id) || i}>{cols.map((c) => <td key={c}>{str(r[c])}</td>)}</tr>)}</tbody>
      </table>
    </div>
  );
}

function Money({ id, currency, run }: { id: string; currency: string; run: Run }) {
  const [rows, setRows] = useState<Obj[]>([]);
  const [editing, setEditing] = useState("");
  const [form, setForm] = useState({ investor_name: "", amount: "", date: "", status: "committed", notes: "" });
  const load = useCallback(async () => {
    const answer = await run("investments", { id });
    if (answer !== undefined) setRows(arr(obj(answer).data));
  }, [id, run]);
  useEffect(() => {
    void load();
  }, [load]);
  const set = (key: string, value: string) => setForm((f) => ({ ...f, [key]: value }));
  async function submit() {
    const answer = editing ? await run("update_investment", { id, iid: editing, ...form }) : await run("create_investment", { id, ...form });
    if (answer !== undefined) {
      setEditing("");
      setForm({ investor_name: "", amount: "", date: "", status: "committed", notes: "" });
      await load();
    }
  }
  return (
    <>
      <p className="note">Money records are what you recorded as committed or paid. Investors are names you type.</p>
      {rows.length === 0 ? <p className="note">No money records yet.</p> : (
        <div className="table-scroll">
          <table>
            <thead><tr><th>Investor</th><th>Amount</th><th>Status</th><th>Date</th><th /></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={str(r.id)}>
                  <td>{str(r.investor_name)}</td><td>{money(r.amount, r.currency)}</td><td>{str(r.status)}</td><td>{str(r.date).slice(0, 10)}</td>
                  <td><button type="button" className="text-link" onClick={() => { setEditing(str(r.id)); setForm({ investor_name: str(r.investor_name), amount: str(r.amount), date: str(r.date).slice(0, 10), status: str(r.status) || "committed", notes: str(r.notes) }); }}>Edit</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <h3>{editing ? "Change money record" : "Record money"}</h3>
      <div className="actions" style={GRID}>
        <label className="field">Investor name<input value={form.investor_name} onChange={(e) => set("investor_name", e.target.value)} /></label>
        <label className="field">Amount {currency}<input type="number" min={0} value={form.amount} onChange={(e) => set("amount", e.target.value)} /></label>
        <label className="field">Date<input type="date" value={form.date} onChange={(e) => set("date", e.target.value)} /></label>
        <label className="field">Status<select value={form.status} onChange={(e) => set("status", e.target.value)}><option>committed</option><option>received</option><option>refunded</option></select></label>
        <label className="field">Notes<input value={form.notes} onChange={(e) => set("notes", e.target.value)} /></label>
        <button type="button" className="primary" disabled={!form.investor_name.trim() || form.amount === "" || !form.date} onClick={submit}>{editing ? "Save change" : "Record"}</button>
        {editing ? <button type="button" className="secondary" onClick={() => { setEditing(""); setForm({ investor_name: "", amount: "", date: "", status: "committed", notes: "" }); }}>Cancel</button> : null}
      </div>
    </>
  );
}

function Requests({ id, run }: { id: string; run: Run }) {
  const [rows, setRows] = useState<Obj[]>([]);
  const [one, setOne] = useState<Obj | null>(null);
  const [form, setForm] = useState({ kind: "follow_up", subject: "", note: "" });
  const load = useCallback(async () => {
    const answer = await run("requests", { id });
    if (answer !== undefined) setRows(arr(obj(answer).data));
  }, [id, run]);
  useEffect(() => {
    void load();
  }, [load]);
  return (
    <>
      <p className="note">Ask Narro for help on this round. Documents, data room and capital call requests need a subject: the investor you typed.</p>
      <div className="actions" style={GRID}>
        <label className="field">Kind<select value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value })}>{REQUEST_KINDS.map((k) => <option key={k}>{k}</option>)}</select></label>
        <label className="field">Subject<input value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} /></label>
        <label className="field">Note<input value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} /></label>
        <button type="button" className="primary" onClick={async () => {
          const answer = await run("create_request", { id, ...form });
          if (answer !== undefined) { setOne(obj(answer)); await load(); }
        }}>Send request</button>
      </div>
      {rows.length === 0 ? <p className="note">No requests yet.</p> : (
        <div className="table-scroll">
          <table>
            <thead><tr><th>Kind</th><th>Subject</th><th>Status</th><th>Created</th><th /></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={str(r.id)}>
                  <td>{str(r.kind)}</td><td>{str(r.subject)}</td><td><span className="status-chip">{str(r.status)}</span></td><td>{str(r.created_at)}</td>
                  <td><button type="button" className="text-link" onClick={async () => { const a = await run("get_request", { id, rid: r.id }); if (a !== undefined) setOne(obj(a)); }}>Open</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {one ? (
        <div className="note">
          <p><strong>{str(one.kind)}</strong> ({str(one.status)}) {str(one.subject)} {str(one.note)}</p>
          {arr(one.thread).length === 0 ? <p>No replies yet.</p> : arr(one.thread).map((m, i) => <p key={str(m.id) || i}>{str(m.by)}: {str(m.text)}</p>)}
        </div>
      ) : null}
    </>
  );
}
