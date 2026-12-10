"use client";

import { useEffect, useMemo, useState } from "react";
import { postFeature, Split } from "@/features/feature-frame";
import { GROUPS, PRIOR_SOURCES, SUB_CATEGORIES, USE_OF_FUNDS, type FieldDef, type RowSet } from "./fields";
import { buildPatch, type Form, type Row } from "./patch";

type Obj = Record<string, unknown>;
type Item = { key: string; label: string; level: string; unlocks: string[]; why?: string; ok: boolean; example?: string; send?: { method: string; path: string; field: string } };
type Loaded = { company: Obj | null; readiness: Obj | null; requirements: Obj | null; errors: { company: string; readiness: string; requirements: string }; receipt?: Obj };

const text = (v: unknown) => (v == null ? "" : String(v));
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const nice = (s: string) => s.replace(/_/g, " ");

function emptyForm(company: Obj | null): Form {
  const values: Record<string, string> = {};
  for (const group of GROUPS) for (const f of group.fields) values[f.key] = text(company?.[f.key]);
  return { values, subs: list(company?.sub_categories).map(String), rows: {} };
}

function itemsOf(readiness: Obj | null): Item[] {
  return list(readiness?.items).map((raw) => {
    const o = raw as Obj;
    return { key: text(o.key), label: text(o.label), level: text(o.level), unlocks: list(o.unlocks).map(String), why: o.why ? text(o.why) : undefined, ok: o.ok === true, example: o.example ? text(o.example) : undefined, send: o.send as Item["send"] };
  });
}

function Control({ def, value, onChange, placeholder }: { def: FieldDef; value: string; onChange: (v: string) => void; placeholder?: string }) {
  const id = `f-${def.key}`;
  if (def.kind === "select") {
    return (
      <select id={id} value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">Not set</option>
        {def.options?.map((o) => <option key={o} value={o}>{nice(o)}</option>)}
      </select>
    );
  }
  if (def.kind === "area") return <textarea id={id} rows={3} value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />;
  return <input id={id} value={value} placeholder={placeholder} inputMode={def.kind === "text" ? undefined : "decimal"} onChange={(e) => onChange(e.target.value)} />;
}

function Need({ item }: { item: Item | undefined }) {
  if (!item || item.ok) return null;
  return (
    <p className="sub">
      {item.level === "required" ? "Needs this" : item.level === "recommended" ? "Recommended" : "Optional"}
      {item.unlocks.length ? ` to unlock ${item.unlocks.map(nice).join(", ")}` : ""}.{item.why ? ` ${item.why}` : ""}
    </p>
  );
}

function RowsEditor({ set, rows, onChange }: { set: RowSet; rows: Row[]; onChange: (rows: Row[]) => void }) {
  const edit = (i: number, key: string, v: string) => onChange(rows.map((r, j) => (j === i ? { ...r, [key]: v } : r)));
  return (
    <div style={{ margin: "14px 0" }}>
      <p className="section-label">{set.label.toUpperCase()} ({rows.length} of {set.max})</p>
      {rows.map((row, i) => (
        <div key={i} className="form-grid" style={{ marginBottom: 10, paddingBottom: 10, borderBottom: "1px solid var(--line)" }}>
          {set.cols.map((col) => (
            <div className="field" key={col.key}>
              <label htmlFor={`r-${set.key}-${i}-${col.key}`}>{col.label}</label>
              {col.kind === "select" ? (
                <select id={`r-${set.key}-${i}-${col.key}`} value={row[col.key] ?? ""} onChange={(e) => edit(i, col.key, e.target.value)}>
                  <option value="">Not set</option>
                  {col.options?.map((o) => <option key={o} value={o}>{nice(o)}</option>)}
                </select>
              ) : (
                <input id={`r-${set.key}-${i}-${col.key}`} value={row[col.key] ?? ""} onChange={(e) => edit(i, col.key, e.target.value)} />
              )}
            </div>
          ))}
          <button className="text-link" type="button" onClick={() => onChange(rows.filter((_, j) => j !== i))}>Remove</button>
        </div>
      ))}
      <button className="secondary" type="button" disabled={rows.length >= set.max} onClick={() => onChange([...rows, {}])}>Add {set.label.toLowerCase().replace(/s$/, "")}</button>
    </div>
  );
}

/** Screen 2: the company intake, with the readiness read inline. */
export function ProfileView() {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [form, setForm] = useState<Form>({ values: {}, subs: [], rows: {} });
  const [initial, setInitial] = useState<Form>({ values: {}, subs: [], rows: {} });
  const [currency, setCurrency] = useState("CAD");
  const [group, setGroup] = useState("identity");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [receipt, setReceipt] = useState<Obj | null>(null);
  const [showOptional, setShowOptional] = useState(false);

  function take(data: Loaded, keepForm: boolean) {
    setLoaded(data);
    const company = data.company ? ((data.company.company as Obj | undefined) ?? null) : null;
    const base = emptyForm(company);
    setInitial(base);
    if (!keepForm) setForm(base);
    else setForm((prev) => ({ values: { ...prev.values, ...base.values }, subs: base.subs, rows: {} }));
    const cur = text(company?.raise_currency);
    if (cur === "CAD" || cur === "USD") setCurrency(cur);
  }

  useEffect(() => {
    postFeature("/api/profile", "load")
      .then((data) => take(data as Loaded, false))
      .catch((cause) => setError(cause instanceof Error ? cause.message : "The call failed."));
  }, []);

  const items = useMemo(() => itemsOf(loaded?.readiness ?? null), [loaded]);
  const byField = useMemo(() => {
    const map: Record<string, Item> = {};
    for (const item of items) {
      const field = item.send?.field ?? item.key;
      if (!map[field] || (map[field].ok && !item.ok)) map[field] = item;
    }
    return map;
  }, [items]);

  const setValue = (key: string, v: string) => setForm((p) => ({ ...p, values: { ...p.values, [key]: v } }));
  const setRows = (key: string, rows: Row[]) => setForm((p) => ({ ...p, rows: { ...p.rows, [key]: rows } }));

  async function save() {
    setError("");
    setReceipt(null);
    let patch: Record<string, unknown>;
    try {
      patch = buildPatch(form, initial, currency);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "A value is not valid.");
      return;
    }
    if (!Object.keys(patch).length) {
      setError("Nothing to save: change or fill at least one field.");
      return;
    }
    setBusy(true);
    try {
      const data = (await postFeature("/api/profile", "save", { patch })) as Loaded;
      take(data, true);
      setReceipt(data.receipt ?? null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The call failed.");
    } finally {
      setBusy(false);
    }
  }

  const active = GROUPS.find((g) => g.id === group) ?? GROUPS[0];
  const missing = items.filter((i) => !i.ok);
  const shown = missing.filter((i) => showOptional || i.level !== "optional");
  const readiness = loaded?.readiness;
  const summary = (readiness?.summary as Obj | undefined) ?? {};

  const form_ = (
    <>
      <h2>Company intake</h2>
      <p className="sub">Every field is optional. Only fields you change or fill are sent. Money is typed in whole units and sent as minor units.</p>
      <div className="segment" style={{ flexWrap: "wrap", margin: "12px 0", justifyContent: "flex-start" }}>
        {GROUPS.map((g) => (
          <button key={g.id} type="button" data-active={g.id === group} onClick={() => setGroup(g.id)}>{g.label}</button>
        ))}
      </div>
      <div className="field" style={{ maxWidth: 220, marginBottom: 12 }}>
        <label htmlFor="money-currency">Currency for money fields in this save</label>
        <select id="money-currency" value={currency} onChange={(e) => setCurrency(e.target.value)}>
          <option value="CAD">CAD</option>
          <option value="USD">USD</option>
        </select>
      </div>
      <div className="form-grid">
        {active.fields.map((def) => (
          <div className="field" key={def.key} style={def.kind === "area" ? { gridColumn: "1 / -1" } : undefined}>
            <label htmlFor={`f-${def.key}`}>{def.label}</label>
            <Control def={def} value={form.values[def.key] ?? ""} onChange={(v) => setValue(def.key, v)} placeholder={byField[def.key]?.example} />
            <Need item={byField[def.key]} />
          </div>
        ))}
      </div>
      {active.special === "sub_categories" ? (
        <div className="field" style={{ margin: "12px 0" }}>
          <label htmlFor="sub-add">Sub-categories (up to 10)</label>
          <select id="sub-add" value="" disabled={form.subs.length >= 10} onChange={(e) => e.target.value && !form.subs.includes(e.target.value) && setForm((p) => ({ ...p, subs: [...p.subs, e.target.value] }))}>
            <option value="">Add a sub-category</option>
            {SUB_CATEGORIES.filter((s) => !form.subs.includes(s)).map((s) => <option key={s} value={s}>{nice(s)}</option>)}
          </select>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 8 }}>
            {form.subs.map((s) => (
              <button key={s} type="button" className="status-chip" onClick={() => setForm((p) => ({ ...p, subs: p.subs.filter((x) => x !== s) }))}>{nice(s)} x</button>
            ))}
          </div>
          <Need item={byField.sub_categories} />
        </div>
      ) : null}
      {active.special === "use_of_funds" ? (
        <>
          <p className="section-label">USE OF FUNDS</p>
          <div className="form-grid">
            {USE_OF_FUNDS.map((k) => (
              <div className="field" key={k}>
                <label htmlFor={`uof-${k}`}>{nice(k)}</label>
                <input id={`uof-${k}`} inputMode="decimal" value={form.values[`uof.${k}`] ?? ""} onChange={(e) => setValue(`uof.${k}`, e.target.value)} />
              </div>
            ))}
          </div>
          <Need item={byField.use_of_funds} />
          <p className="section-label">PRIOR FUNDING</p>
          <div className="form-grid">
            <div className="field">
              <label htmlFor="prior-received">Funding received</label>
              <select id="prior-received" value={form.values["prior.received"] ?? ""} onChange={(e) => setValue("prior.received", e.target.value)}>
                <option value="">Not set</option>
                <option value="yes">Yes</option>
                <option value="no">No</option>
              </select>
            </div>
            <div className="field">
              <label htmlFor="prior-amount">Total received</label>
              <input id="prior-amount" inputMode="decimal" value={form.values["prior.amount"] ?? ""} onChange={(e) => setValue("prior.amount", e.target.value)} />
            </div>
          </div>
          <RowsEditor set={PRIOR_SOURCES} rows={form.rows.sources ?? []} onChange={(r) => setRows("sources", r)} />
        </>
      ) : null}
      {active.special === "cap_table" ? (
        <div className="field" style={{ maxWidth: 220 }}>
          <label htmlFor="cap-pool">Option pool (%)</label>
          <input id="cap-pool" inputMode="decimal" value={form.values["cap.option_pool_percent"] ?? ""} onChange={(e) => setValue("cap.option_pool_percent", e.target.value)} />
          <Need item={byField.cap_table} />
        </div>
      ) : null}
      {active.rows?.map((set) => <RowsEditor key={set.key} set={set} rows={form.rows[set.key] ?? []} onChange={(r) => setRows(set.key, r)} />)}
      {active.id === "team" ? <Need item={byField.team} /> : null}
      <div className="card-actions" style={{ justifyContent: "flex-start", marginTop: 16 }}>
        <button className="primary" type="button" disabled={busy || !loaded} onClick={save}>{busy ? "Saving" : "Save changes"}</button>
      </div>
      {error ? <p className="error">{error}</p> : null}
      {receipt ? (
        <div className="ok">
          <p>Saved. Applied: {list(receipt.applied).map(String).join(", ") || "nothing"}.{receipt.pending ? " Some changes are pending." : ""}</p>
          {list(receipt.kept).length ? <p>Kept as they were: {list(receipt.kept).map((k) => `${text((k as Obj).field)} (${text((k as Obj).reason)})`).join(", ")}.</p> : null}
          {list(receipt.held).length ? <p>Held: {list(receipt.held).map(String).join(", ")}.</p> : null}
          {receipt.requirements ? <p>{text((receipt.requirements as Obj).hint)}</p> : null}
        </div>
      ) : null}
    </>
  );

  const unlocks = list(readiness?.unlocks) as Obj[];
  const features = list(loaded?.requirements?.features) as Obj[];

  const side = (
    <>
      <h2>Readiness</h2>
      {loaded?.errors.readiness ? <p className="error">{loaded.errors.readiness}</p> : null}
      {readiness ? (
        <>
          <p><span className="status-chip">{nice(text(readiness.state))}</span></p>
          <p className="sub">{text(readiness.message)}</p>
          <div className="stats" style={{ gridTemplateColumns: "repeat(2, 1fr)" }}>
            <div className="stat panel"><b>{text(summary.required_missing)}</b><span>Required missing</span></div>
            <div className="stat panel"><b>{text(summary.recommended_missing)}</b><span>Recommended missing</span></div>
          </div>
          <p className="section-label">WHAT IT UNLOCKS</p>
          {unlocks.map((u) => (
            <p key={text(u.unlock)} className="sub">
              <span className="status-chip" data-open={u.state === "ready" ? "false" : "true"}>{nice(text(u.unlock))}: {text(u.state)}</span>{" "}
              {list(u.required_missing).length ? `Needs ${list(u.required_missing).map((x) => nice(String(x))).join(", ")}.` : ""}
            </p>
          ))}
          <p className="section-label">WHAT IS MISSING AND WHY</p>
          {shown.length === 0 ? <p className="sub">Nothing missing at this level.</p> : null}
          <ul style={{ listStyle: "none", padding: 0, margin: 0 }}>
            {shown.map((item) => (
              <li key={item.key} style={{ padding: "10px 0", borderTop: "1px solid var(--line)" }}>
                <b>{item.label}</b> <span className="badge" data-fill={item.level === "required"}>{item.level.toUpperCase()}</span>
                {item.unlocks.length ? <p className="sub">Unlocks {item.unlocks.map(nice).join(", ")}</p> : null}
                {item.why ? <p className="why-copy">{item.why}</p> : null}
                {item.send ? <p className="sub">{item.send.method} {item.send.path}, field {item.send.field}{item.example ? `, for example ${item.example}` : ""}</p> : null}
              </li>
            ))}
          </ul>
          <button className="text-link" type="button" onClick={() => setShowOptional((v) => !v)}>{showOptional ? "Hide optional fields" : `Show optional fields (${text(summary.optional_missing)})`}</button>
        </>
      ) : null}
      <h2 style={{ marginTop: 22 }}>What each feature needs</h2>
      {loaded?.errors.requirements ? <p className="error">{loaded.errors.requirements}</p> : null}
      {features.map((f) => (
        <div key={text(f.feature)} style={{ padding: "8px 0", borderTop: "1px solid var(--line)" }}>
          <b>{text(f.label)}</b> <span className="status-chip" data-open={f.status === "ready" ? "false" : "true"}>{text(f.status)}</span>
          {list(f.missing).length ? <p className="sub">Missing: {list(f.missing).map(String).join(", ")}</p> : null}
          {list(f.recommended).length ? <p className="sub">Recommended: {list(f.recommended).map(String).join(", ")}</p> : null}
          {f.hint ? <p className="sub">{text(f.hint)}</p> : null}
          {f.warning ? <p className="sub">{text(f.warning)}</p> : null}
        </div>
      ))}
    </>
  );

  return (
    <>
      <p className="kicker">Screen 2</p>
      <h1>Company profile</h1>
      <p className="lede">The full intake, saved with PATCH /me/company. The readiness read beside it says what each missing field unlocks.</p>
      {!loaded && !error ? <p className="sub">Loading the company.</p> : null}
      {loaded?.errors.company ? <p className="error">{loaded.errors.company}</p> : null}
      <Split main={form_} side={side} />
    </>
  );
}
