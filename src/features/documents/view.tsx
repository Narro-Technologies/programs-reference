"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { postFeature } from "@/features/feature-frame";

type Doc = { id: string; kind: string; title?: string; file_name: string; size_bytes?: number; status: string; reason?: string; visibility?: string; uploaded_at?: string; proposals?: { open?: number; applied?: number; declined?: number } };
type Proposal = { id: string; label?: string; field: string; section?: string; current?: string; proposed: string; confidence: number; source_page?: number; source_quote?: string; kind: string; state: string; auto_applied?: boolean };
type Sent = { name: string; state: "sending" | "sent" | "error"; message: string };

const KINDS = ["pitch_deck", "executive_summary", "use_of_funds", "certificate_incorporation", "cap_table", "shareholder_list", "org_chart", "team_bios", "historical_pl", "balance_sheet", "cash_flow", "burn_rate", "financial_forecast", "product_demos", "customer_contract", "bank_statement", "logo", "other"];
const STEPS = ["received", "scanning", "extracting", "review_ready"];
const BUSY = ["awaiting_upload", "received", "scanning", "extracting"];
const nice = (s: string) => s.replace(/_/g, " ");
const size = (n?: number) => (n == null ? "" : n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

function Track({ doc }: { doc: Doc }) {
  const at = STEPS.indexOf(doc.status);
  if (at < 0) {
    return <span className="status-chip" data-open={doc.status === "applied" ? "false" : "true"}>{nice(doc.status)}{doc.reason ? `: ${nice(doc.reason)}` : ""}</span>;
  }
  return (
    <span style={{ display: "inline-flex", gap: 4, flexWrap: "wrap" }}>
      {STEPS.map((step, i) => (
        <span key={step} className="status-chip" data-open={i === at ? "true" : i < at ? "false" : undefined} style={i > at ? { opacity: 0.5 } : undefined}>{nice(step)}</span>
      ))}
    </span>
  );
}

/** Screen 3: drop files in, watch each one move through Narro's reading, then accept or decline what it proposes. */
export function DocumentsView() {
  const [docs, setDocs] = useState<Doc[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [kind, setKind] = useState("pitch_deck");
  const [title, setTitle] = useState("");
  const [visibility, setVisibility] = useState("narro_only");
  const [sent, setSent] = useState<Sent[]>([]);
  const [over, setOver] = useState(false);
  const [error, setError] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const [proposals, setProposals] = useState<Proposal[]>([]);
  const [busy, setBusy] = useState("");
  const input = useRef<HTMLInputElement>(null);

  const refresh = useCallback(async () => {
    try {
      const data = (await postFeature("/api/documents", "list")) as { data: Doc[] };
      setDocs(data.data);
      setError("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The call failed.");
    } finally {
      setLoaded(true);
    }
  }, []);

  const loadProposals = useCallback(async (id: string) => {
    try {
      const data = (await postFeature("/api/documents", "proposals", { id })) as { data: Proposal[] };
      setProposals(data.data);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The call failed.");
    }
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);

  // While any file is still being read, check again every few seconds.
  const waiting = docs.some((d) => BUSY.includes(d.status));
  useEffect(() => {
    if (!waiting) return;
    const timer = setInterval(() => {
      void refresh();
      if (open) void loadProposals(open);
    }, 4000);
    return () => clearInterval(timer);
  }, [waiting, refresh, loadProposals, open]);

  async function send(files: File[]) {
    for (const file of files) {
      const form = new FormData();
      form.set("file", file);
      form.set("kind", kind);
      form.set("visibility", visibility);
      if (title.trim()) form.set("title", title.trim());
      setSent((p) => [...p, { name: file.name, state: "sending", message: "Sending" }]);
      let result: Sent;
      try {
        const response = await fetch("/api/documents", { method: "POST", body: form });
        const body = (await response.json()) as { data?: Doc; message?: string; code?: string; hint?: string | null; request_id?: string | null };
        if (!response.ok) throw new Error([body.message || "The upload failed.", body.code ? `(${body.code})` : "", body.hint ? `Next: ${body.hint}` : "", body.request_id ? `Request ${body.request_id}.` : ""].filter(Boolean).join(" "));
        result = { name: file.name, state: "sent", message: `Received as ${body.data?.id ?? "a document"}, status ${body.data?.status ?? "not returned"}.` };
      } catch (cause) {
        result = { name: file.name, state: "error", message: cause instanceof Error ? cause.message : "The upload failed." };
      }
      setSent((p) => p.map((s) => (s.name === file.name && s.state === "sending" ? result : s)));
    }
    setTitle("");
    await refresh();
  }

  async function act(action: string, id: string, docId?: string) {
    setBusy(`${action}:${id}`);
    setError("");
    try {
      await postFeature("/api/documents", action, { id });
      await refresh();
      const target = docId ?? (action === "accept_all" ? id : open);
      if (target && action !== "delete") await loadProposals(target);
      if (action === "delete" && open === id) { setOpen(null); setProposals([]); }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The call failed.");
    } finally {
      setBusy("");
    }
  }

  const current = docs.find((d) => d.id === open);
  const openCount = proposals.filter((p) => p.state === "open").length;

  return (
    <>
      <p className="kicker">Screen 3</p>
      <h1>Documents</h1>
      <p className="lede">Each file becomes a typed file in the data room, is scanned, and is read by Narro. What it reads comes back as proposed profile changes for you to accept or decline.</p>

      <section className="panel">
        <h2>Add files</h2>
        <div className="form-grid" style={{ marginBottom: 12 }}>
          <div className="field">
            <label htmlFor="doc-kind">Kind</label>
            <select id="doc-kind" value={kind} onChange={(e) => setKind(e.target.value)}>{KINDS.map((k) => <option key={k} value={k}>{nice(k)}</option>)}</select>
          </div>
          <div className="field">
            <label htmlFor="doc-title">Title (optional)</label>
            <input id="doc-title" value={title} maxLength={160} onChange={(e) => setTitle(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="doc-vis">Visibility</label>
            <select id="doc-vis" value={visibility} onChange={(e) => setVisibility(e.target.value)}>
              <option value="narro_only">Narro only</option>
              <option value="investors_after_intro">Investors after an introduction</option>
            </select>
          </div>
        </div>
        <div
          onDragOver={(e) => { e.preventDefault(); setOver(true); }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => { e.preventDefault(); setOver(false); void send(Array.from(e.dataTransfer.files)); }}
          style={{ border: `2px dashed ${over ? "var(--purple)" : "var(--line-strong)"}`, borderRadius: 14, padding: 28, textAlign: "center", background: over ? "#f3e8ff" : "#fff" }}
        >
          <p style={{ margin: "0 0 10px" }}>Drop files here as <b>{nice(kind)}</b>. PDF, Word, Excel, CSV, PowerPoint or images, up to 50 MB each. Files over 8 MB go by signed address.</p>
          <button className="secondary" type="button" onClick={() => input.current?.click()}>Choose files</button>
          <input ref={input} type="file" multiple hidden onChange={(e) => { const files = Array.from(e.target.files ?? []); e.target.value = ""; void send(files); }} />
        </div>
        {sent.map((s, i) => (
          <p key={i} className={s.state === "error" ? "error" : s.state === "sent" ? "ok" : "sub"}><b>{s.name}</b>: {s.message}</p>
        ))}
      </section>

      <section className="panel" style={{ marginTop: 16 }}>
        <h2>Your documents</h2>
        {error ? <p className="error">{error}</p> : null}
        {!loaded ? <p className="sub">Loading.</p> : docs.length === 0 ? <p className="sub">No documents yet.</p> : (
          <div className="table-scroll">
            <table>
              <thead><tr><th>File</th><th>Kind</th><th>Progress</th><th>Proposals</th><th /></tr></thead>
              <tbody>
                {docs.map((d) => (
                  <tr key={d.id}>
                    <td><div className="person">{d.title || d.file_name}</div><div className="sub">{d.file_name} {size(d.size_bytes)} {d.id}</div></td>
                    <td>{nice(d.kind)}</td>
                    <td><Track doc={d} /></td>
                    <td>{d.proposals ? `${d.proposals.open ?? 0} open, ${d.proposals.applied ?? 0} applied, ${d.proposals.declined ?? 0} declined` : ""}</td>
                    <td>
                      <button className="text-link" type="button" onClick={() => { setOpen(d.id); void loadProposals(d.id); }}>Review proposals</button>{" "}
                      <button className="text-link" type="button" disabled={busy === `delete:${d.id}`} onClick={() => void act("delete", d.id)}>Delete</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {current ? (
        <section className="panel" style={{ marginTop: 16 }}>
          <div className="card-actions" style={{ marginTop: 0 }}>
            <h2>Proposed changes from {current.title || current.file_name}</h2>
            <button className="primary" type="button" disabled={openCount === 0 || Boolean(busy)} onClick={() => void act("accept_all", current.id, current.id)}>Accept all open ({openCount})</button>
          </div>
          <p className="sub">Fill: the field is empty. Update or conflict: the field already has a value, so it waits for you.</p>
          {proposals.length === 0 ? <p className="sub">No proposals yet. {BUSY.includes(current.status) ? "Narro is still reading this file." : ""}</p> : null}
          {proposals.map((p) => (
            <div key={p.id} style={{ padding: "12px 0", borderTop: "1px solid var(--line)" }}>
              <b>{p.label || p.field}</b> <span className="status-chip">{p.kind}</span> <span className="status-chip" data-open={p.state === "open" ? "true" : "false"}>{p.state}{p.auto_applied ? ", applied automatically" : ""}</span>
              <p style={{ margin: "6px 0" }}>{p.current ? <>Now: <s>{p.current}</s>. </> : null}Proposed: <b>{p.proposed}</b></p>
              <p className="sub">{p.section ? `${p.section}, ` : ""}{p.field}. Confidence {Math.round(p.confidence * 100)}%{p.source_page != null ? `, page ${p.source_page}` : ""}.{p.source_quote ? ` "${p.source_quote}"` : ""}</p>
              {p.state === "open" ? (
                <div className="card-actions" style={{ justifyContent: "flex-start" }}>
                  <button className="primary" type="button" disabled={Boolean(busy)} onClick={() => void act("accept", p.id, current.id)}>Accept</button>
                  <button className="secondary" type="button" disabled={Boolean(busy)} onClick={() => void act("decline", p.id, current.id)}>Decline</button>
                </div>
              ) : null}
            </div>
          ))}
        </section>
      ) : null}
    </>
  );
}
