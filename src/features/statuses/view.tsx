"use client";

import { useEffect, useState } from "react";
import { postFeature } from "../feature-frame";
import { dateText } from "../matches/parts";

type Label = { code: string; label: string };
type Catalog = { intro?: Label[]; application?: Label[]; pilot_request?: Label[]; service_request?: Label[] };
type Row = { id: string; title: string; code: string; label: string; updated?: string; detail?: string };
type Page<T> = { data?: T[] };
type IntroItem = { id: string; status: string; status_label?: string; ask_type?: string; target_ref?: string; message?: string; updated_at?: string; routed_to?: string; reason_code?: string };
type PilotReq = { id: string; pilot_name?: string; host_name?: string; status: string; status_label?: string; updated_at?: string };
type OppItem = { id: string; name: string; downstream?: { id?: string; status?: string; status_label?: string; updated_at?: string } };
type Overview = {
  labels: Catalog | null;
  intros: Page<IntroItem> | null;
  pilotRequests: Page<PilotReq> | null;
  programs: Page<OppItem> | null;
  services: Page<OppItem> | null;
  errors: Record<string, string>;
};

function oppRows(page: Page<OppItem> | null): Row[] {
  return (page?.data ?? []).filter((o) => o.downstream?.status).map((o) => ({ id: o.id, title: o.name, code: o.downstream?.status ?? "", label: o.downstream?.status_label ?? "", updated: o.downstream?.updated_at, detail: o.downstream?.id }));
}

function Track({ catalog, code }: { catalog?: Label[]; code: string }) {
  if (!catalog || catalog.length === 0) return null;
  return (
    <div className="stage-track">
      {catalog.map((c) => <span key={c.code} data-on={c.code === code}>{c.label}</span>)}
    </div>
  );
}

function Section({ title, catalog, rows, error, onRefresh }: { title: string; catalog?: Label[]; rows: Row[]; error: string; onRefresh?: (row: Row) => Promise<void> }) {
  return (
    <section className="panel" style={{ marginBottom: 16 }}>
      <h2>{title}</h2>
      {error ? <p className="error">{error}</p> : null}
      {!error && rows.length === 0 ? <p className="quiet">Nothing here yet.</p> : null}
      {rows.map((row) => (
        <div className="pipe" key={row.id} style={{ display: "block" }}>
          <div style={{ display: "flex", justifyContent: "space-between", gap: 12, alignItems: "center" }}>
            <div>
              <b>{row.title}</b>
              <div className="sub">{[row.detail, row.updated ? `Updated ${dateText(row.updated)}` : ""].filter(Boolean).join(" · ")}</div>
            </div>
            <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
              <span className="status-chip">{row.label || row.code}</span>
              {onRefresh ? <button className="text-link" onClick={() => onRefresh(row)}>Refresh</button> : null}
            </div>
          </div>
          <Track catalog={catalog} code={row.code} />
        </div>
      ))}
    </section>
  );
}

export function StatusesView() {
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");

  useEffect(() => {
    postFeature("/api/statuses", "overview").then((d) => setData(d as Overview)).catch((c) => setError(c instanceof Error ? c.message : "The call failed."));
  }, []);

  async function refreshIntro(row: Row) {
    try {
      const fresh = (await postFeature("/api/statuses", "intro", { id: row.id })) as IntroItem;
      setData((prev) => (prev ? { ...prev, intros: { data: (prev.intros?.data ?? []).map((i) => (i.id === fresh.id ? fresh : i)) } } : prev));
      setNote("");
    } catch (cause) {
      setNote(cause instanceof Error ? cause.message : "The call failed.");
    }
  }
  async function refreshOpp(row: Row, which: "programs" | "services") {
    try {
      const fresh = (await postFeature("/api/statuses", "opportunity", { id: row.id })) as OppItem;
      setData((prev) => (prev ? { ...prev, [which]: { data: (prev[which]?.data ?? []).map((o) => (o.id === fresh.id ? fresh : o)) } } : prev));
      setNote("");
    } catch (cause) {
      setNote(cause instanceof Error ? cause.message : "The call failed.");
    }
  }

  const intros: Row[] = (data?.intros?.data ?? []).map((i) => ({ id: i.id, title: i.ask_type ? i.ask_type.replace(/_/g, " ") : "Introduction request", code: i.status, label: i.status_label ?? "", updated: i.updated_at, detail: i.id }));
  const pilots: Row[] = (data?.pilotRequests?.data ?? []).map((r) => ({ id: r.id, title: r.pilot_name ?? "Pilot request", code: r.status, label: r.status_label ?? "", updated: r.updated_at, detail: [r.host_name, r.id].filter(Boolean).join(" · ") }));

  return (
    <>
      <p className="kicker">STATUSES</p>
      <h1>Statuses</h1>
      <p className="lede">Where each introduction, application, pilot request and service request stands, with the labels Narro uses.</p>
      {error ? <p className="error">{error}</p> : null}
      {note ? <p className="error">{note}</p> : null}
      {!data && !error ? <p className="quiet">Loading.</p> : null}
      {data ? (
        <>
          {data.errors.labels ? <p className="error">{data.errors.labels}</p> : null}
          <Section title="Introductions" catalog={data.labels?.intro} rows={intros} error={data.errors.intros} onRefresh={refreshIntro} />
          <Section title="Applications" catalog={data.labels?.application} rows={oppRows(data.programs)} error={data.errors.programs} onRefresh={(row) => refreshOpp(row, "programs")} />
          <Section title="Pilot requests" catalog={data.labels?.pilot_request} rows={pilots} error={data.errors.pilotRequests} />
          <Section title="Service requests" catalog={data.labels?.service_request} rows={oppRows(data.services)} error={data.errors.services} onRefresh={(row) => refreshOpp(row, "services")} />
        </>
      ) : null}
    </>
  );
}
