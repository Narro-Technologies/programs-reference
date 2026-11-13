"use client";

import { useEngagement } from "@/components/use-engagement";
import { introAccount, introIsOpen } from "@/lib/engagement";
import { placeLine } from "@/lib/format";
import type { IntroRecord, InvestorSummary } from "@/lib/types";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";

type View = "table" | "cards";

const TYPES = [
  ["", "All types"],
  ["angel", "Angel"],
  ["institutional", "Institutional"],
  ["family_office", "Family office"],
  ["corporate_vc", "Corporate VC"],
  ["government_fund", "Government fund"],
] as const;

const TIERS = [["", "All tiers"], ["A", "Tier A"], ["B", "Tier B"], ["C", "Tier C"]] as const;
const CHEQUES = [["", "Any size"], ["under_25k", "Under $25K"], ["25k_100k", "$25K–$100K"], ["over_100k", "Over $100K"]] as const;
const STATUSES = [
  ["", "Any status"],
  ["not_contacted", "Not contacted"],
  ["intro_requested", "Intro requested"],
  ["in_conversation", "Contacted"],
  ["meeting_booked", "Meeting booked"],
  ["in_diligence", "In diligence"],
  ["passed", "Passed"],
] as const;

function engagementLabel(fallback: string, intro?: IntroRecord): string {
  if (!intro) return fallback;
  return introAccount(intro).title || intro.status_label || fallback;
}

function chequeBand(amount?: number): string {
  if (amount == null) return "";
  if (amount < 2_500_000) return "under_25k";
  if (amount <= 10_000_000) return "25k_100k";
  return "over_100k";
}

export function InvestorsBoard({ founderName, company, raising }: { founderName: string; company: string; raising: boolean }) {
  const [rows, setRows] = useState<InvestorSummary[]>([]);
  const [mode, setMode] = useState<"sample" | "live" | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [view, setView] = useState<View>("table");
  const [q, setQ] = useState("");
  const [type, setType] = useState("");
  const [tier, setTier] = useState("");
  const [cheque, setCheque] = useState("");
  const [sector, setSector] = useState("");
  const [geography, setGeography] = useState("");
  const [status, setStatus] = useState("");
  const [topic, setTopic] = useState("");
  const topicRef = useRef(topic);
  topicRef.current = topic;
  const [warm, setWarm] = useState(false);
  const [openWhy, setOpenWhy] = useState<string | null>(null);
  const engagement = useEngagement();
  const router = useRouter();

  async function load(topicQuery = topicRef.current) {
    setLoading(true);
    setError("");
    const params = new URLSearchParams();
    if (topicQuery.trim()) params.set("topic", topicQuery.trim());
    const response = await fetch(`/api/investors${params.size ? `?${params}` : ""}`);
    const body = (await response.json()) as { data?: InvestorSummary[]; mode?: "sample" | "live"; message?: string };
    if (!response.ok) {
      setError(body.message || "The investor list did not load.");
      setRows([]);
    } else {
      setRows(body.data ?? []);
      setMode(body.mode ?? "sample");
    }
    setLoading(false);
  }

  useEffect(() => {
    void load();
    const onRefresh = () => void load();
    window.addEventListener("portal:refresh", onRefresh);
    return () => window.removeEventListener("portal:refresh", onRefresh);
  }, [founderName]);

  const sectors = useMemo(() => {
    const map = new Map<string, string>();
    for (const row of rows) for (const item of row.sectors ?? []) map.set(item.code, item.label);
    return [...map.entries()];
  }, [rows]);

  const places = useMemo(() => {
    const map = new Map<string, string>();
    for (const row of rows) {
      const label = row.geography?.country_label;
      if (label) map.set(label, label);
    }
    return [...map.keys()];
  }, [rows]);

  const visible = rows.filter((row) => {
    if (type && row.investor_type?.code !== type) return false;
    if (tier && row.tier.code !== tier) return false;
    if (cheque && chequeBand(row.cheque_max?.amount_minor) !== cheque) return false;
    if (sector && !row.sectors?.some((item) => item.code === sector)) return false;
    if (geography && row.geography?.country_label !== geography) return false;
    if (status === "intro_requested") {
      const intro = engagement.byTarget.get(row.id);
      if (!(row.status.code === "intro_requested" || (intro && introIsOpen(intro)))) return false;
    } else if (status && row.status.code !== status) return false;
    if (warm && !row.warm_intro_available) return false;
    if (q.trim()) {
      const blob = [row.name, row.firm, row.role, ...(row.sectors?.map((item) => item.label) ?? [])].join(" ").toLowerCase();
      if (!blob.includes(q.trim().toLowerCase())) return false;
    }
    return true;
  });

  function changed() {
    void load();
    window.dispatchEvent(new Event("portal:refresh"));
  }

  return (
    <>
      <p className="kicker">Investors</p>
      <h1>Investors worth knowing now</h1>
      <p className="lede">
        {raising
          ? `${company} is raising, so these ${rows.length || ""} relationships are the ones to open first.`
          : `${company} isn’t raising, so these ${rows.length || ""} are relationships to warm gently, long before ${founderName.split(" ")[0]} needs them.`}
      </p>
      <p className="quiet">
        {engagement.summary.open} of {engagement.summary.openCap} introductions are open
        {" · "}
        {engagement.summary.window} of {engagement.summary.windowCap} used in the last 30 days.
        An open request blocks a second one to the same person until it is accepted, declined, or withdrawn.
      </p>
      <div className="legend">
        <span><i className="tier" data-tier="A">A</i> Strongest fit, start here.</span>
        <span><i className="tier" data-tier="B">B</i> Good fit, approach after your first five A conversations.</span>
        <span><i className="tier" data-tier="C">C</i> Worth knowing, nurture.</span>
      </div>

      <div className="toolbar">
        <label className="search">
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden><circle cx="7" cy="7" r="4.5" stroke="currentColor"/><path d="M10.5 10.5L14 14" stroke="currentColor"/></svg>
          <input value={q} onChange={(event) => setQ(event.target.value)} placeholder="Search name, firm or sector" aria-label="Search investors" />
        </label>
        <div className="segment" role="group" aria-label="Layout">
          <button type="button" data-active={view === "table"} onClick={() => setView("table")}>Table</button>
          <button type="button" data-active={view === "cards"} onClick={() => setView("cards")}>Cards</button>
        </div>
      </div>

      <div className="filters">
        <label className="filter">Type
          <select value={type} onChange={(event) => setType(event.target.value)}>{TYPES.map(([value, label]) => <option key={label} value={value}>{label}</option>)}</select>
        </label>
        <label className="filter">Tier
          <select value={tier} onChange={(event) => setTier(event.target.value)}>{TIERS.map(([value, label]) => <option key={label} value={value}>{label}</option>)}</select>
        </label>
        <label className="filter">Cheque size
          <select value={cheque} onChange={(event) => setCheque(event.target.value)}>{CHEQUES.map(([value, label]) => <option key={label} value={value}>{label}</option>)}</select>
        </label>
        <label className="filter">Sector
          <select value={sector} onChange={(event) => setSector(event.target.value)}>
            <option value="">All sectors</option>
            {sectors.map(([code, label]) => <option key={code} value={code}>{label}</option>)}
          </select>
        </label>
        <label className="filter">Geography
          <select value={geography} onChange={(event) => setGeography(event.target.value)}>
            <option value="">Anywhere</option>
            {places.map((place) => <option key={place} value={place}>{place}</option>)}
          </select>
        </label>
        <label className="filter">Topic
          <input
            value={topic}
            placeholder="Any topic"
            aria-label="Topic"
            onChange={(event) => setTopic(event.target.value)}
            onBlur={() => void load(topic)}
            onKeyDown={(event) => {
              if (event.key === "Enter") void load(topic);
            }}
          />
        </label>
        <label className="filter">Status
          <select value={status} onChange={(event) => setStatus(event.target.value)}>{STATUSES.map(([value, label]) => <option key={label} value={value}>{label}</option>)}</select>
        </label>
        <label className="switch">
          <input type="checkbox" checked={warm} onChange={(event) => setWarm(event.target.checked)} />
          Warm intro available
        </label>
      </div>

      <div className="meta-row">
        <span>{loading ? "Loading the list…" : `Showing ${visible.length} of ${rows.length}`}</span>
        {mode === "sample" ? <span className="sample-pill"><i /> Sample data</span> : mode === "live" ? <span className="sample-pill"><i /> Narro</span> : null}
      </div>
      {error ? <p className="error">{error}</p> : null}

      {view === "table" ? (
        <div className="table-card">
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Name and firm</th>
                  <th>Type</th>
                  <th>Tier</th>
                  <th>Cheque range</th>
                  <th>Stages</th>
                  <th>Sectors</th>
                  <th>Geography</th>
                  <th>Warm intro path</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((row) => {
                  const geo = placeLine(row.geography);
                  const intro = engagement.byTarget.get(row.id);
                  const label = engagementLabel(row.status.label, intro);
                  return (
                    <tr key={row.id} className="investor" onClick={() => router.push(`/investors/${row.id}`)}>
                      <td>
                        <button type="button" className="person linkish" onClick={() => router.push(`/investors/${row.id}`)}>{row.name}</button>
                        <div className="sub">{[row.role, row.firm].filter(Boolean).join(" · ")}</div>
                        <button
                          className="why-toggle"
                          type="button"
                          onClick={(event) => {
                            event.stopPropagation();
                            setOpenWhy(openWhy === row.id ? null : row.id);
                          }}
                        >
                          Why you’re matched ▾
                        </button>
                        {openWhy === row.id ? <p className="why-copy">{row.why_matched}</p> : null}
                      </td>
                      <td>{row.investor_type?.label ?? "—"}</td>
                      <td><span className="tier" data-tier={row.tier.code}>{row.tier.code}</span></td>
                      <td>{row.cheque_range ?? "—"}</td>
                      <td>{row.stages?.map((item) => item.label).join(", ") || "—"}</td>
                      <td>{row.sectors?.map((item) => item.label).join(", ") || "—"}</td>
                      <td><div className="stack"><span>{geo.primary}</span><span className="sub">{geo.secondary}</span></div></td>
                      <td><span className="path" data-empty={!row.warm_intro_available}>{row.warm_intro_available ? row.intro_path || "Warm intro ready" : "No path yet"}</span></td>
                      <td><span className="status-chip" data-open={intro && introIsOpen(intro) ? "true" : undefined}>{label}</span></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="hint">Select a row to open the investor.</div>
        </div>
      ) : (
        <div className="cards">
          {visible.map((row) => {
            const intro = engagement.byTarget.get(row.id);
            return (
              <button key={row.id} className="table-card investor-card" type="button" onClick={() => router.push(`/investors/${row.id}`)}>
                <header>
                  <span>
                    <span className="person">{row.name}</span>
                    <span className="sub" style={{ display: "block" }}>{row.firm}</span>
                  </span>
                  <span className="tier" data-tier={row.tier.code}>{row.tier.code}</span>
                </header>
                <p>{row.why_matched}</p>
                <div className="card-actions">
                  <span className="sub">{row.cheque_range} · {row.investor_type?.label}</span>
                  <span className="status-chip" data-open={intro && introIsOpen(intro) ? "true" : undefined}>{engagementLabel(row.status.label, intro)}</span>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {engagement.error ? <p className="error">{engagement.error}</p> : null}
    </>
  );
}
