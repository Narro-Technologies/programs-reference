import Link from "next/link";

export type Reason = { text: string; evidence?: string[] };
export type Chip = { label: string; value: string };
export type Fit = { band?: string; score?: number };
export type Downstream = { id?: string; status?: string; status_label?: string };
export type Requirement = { key: string; label: string; ok: boolean; send?: string };

export type Opp = {
  id: string;
  kind: string;
  state: string;
  name: string;
  fit?: Fit;
  why?: string;
  reasons?: Reason[];
  gaps?: string[];
  chips?: Chip[];
  deadline_at?: string;
  tier?: string;
  image_url?: string;
  initials?: string;
  action?: { type?: string; label?: string };
  downstream?: Downstream;
  requirements?: Requirement[];
};

/** Narro image address when there is one, else the initials. Never a third-party image. */
export function Avatar({ url, initials, name }: { url?: string | null; initials?: string; name: string }) {
  if (url && url.startsWith("https://")) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img className="irec-avatar" src={url} alt="" width={56} height={56} style={{ objectFit: "cover" }} />;
  }
  const fallback = initials || name.slice(0, 2).toUpperCase();
  return <div className="irec-avatar" aria-hidden="true">{fallback}</div>;
}

export function FitBadge({ fit }: { fit?: Fit }) {
  if (!fit || (fit.band === undefined && fit.score === undefined)) return null;
  const text = [fit.band ? `${fit.band.charAt(0).toUpperCase()}${fit.band.slice(1)} fit` : "Fit", fit.score !== undefined ? String(fit.score) : ""].filter(Boolean).join(" ");
  return <span className="badge">{text}</span>;
}

export function ClosingSoon({ tier }: { tier?: string }) {
  return tier === "critical" || tier === "soon" ? <span className="badge">Closing soon</span> : null;
}

export function dateText(value?: string): string {
  if (!value) return "";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric", timeZone: "UTC" });
}

export function Reasons({ reasons, gaps }: { reasons?: Reason[]; gaps?: string[] }) {
  return (
    <>
      {reasons && reasons.length ? (
        <>
          <p className="section-label">WHY NARRO OFFERED THIS</p>
          <ul>
            {reasons.map((reason, i) => (
              <li key={i}>
                {reason.text}
                {reason.evidence && reason.evidence.length ? <div className="sub">Evidence: {reason.evidence.join("; ")}</div> : null}
              </li>
            ))}
          </ul>
        </>
      ) : null}
      {gaps && gaps.length ? (
        <>
          <p className="section-label">GAPS</p>
          <ul>{gaps.map((gap, i) => <li key={i}>{gap}</li>)}</ul>
        </>
      ) : null}
    </>
  );
}

export function ChipRow({ chips, deadline }: { chips?: Chip[]; deadline?: string }) {
  const list = (chips ?? []).slice(0, 3);
  const hasDeadline = list.some((chip) => /deadline/i.test(chip.label));
  return (
    <div className="badges" style={{ flexWrap: "wrap", marginTop: 10 }}>
      {list.map((chip, i) => <span className="status-chip" key={i}>{chip.label}: {chip.value}</span>)}
      {deadline && !hasDeadline ? <span className="status-chip">Deadline: {dateText(deadline)}</span> : null}
    </div>
  );
}

export function DownstreamChip({ value }: { value?: Downstream }) {
  if (!value || (!value.status && !value.status_label)) return null;
  return <span className="status-chip">{value.status_label || value.status}</span>;
}

export function OppCard({ opp }: { opp: Opp }) {
  return (
    <article className="panel">
      <div style={{ display: "flex", gap: 16, alignItems: "flex-start" }}>
        <Avatar url={opp.image_url} initials={opp.initials} name={opp.name} />
        <div style={{ flex: 1 }}>
          <h2>{opp.name}</h2>
          <div className="badges" style={{ flexWrap: "wrap", marginBottom: 6 }}>
            <FitBadge fit={opp.fit} />
            <ClosingSoon tier={opp.tier} />
            <DownstreamChip value={opp.downstream} />
          </div>
          {opp.why ? <p style={{ margin: "4px 0" }}>{opp.why}</p> : null}
          <ChipRow chips={opp.chips} deadline={opp.deadline_at} />
        </div>
      </div>
      <Reasons reasons={opp.reasons} gaps={opp.gaps} />
      <div className="actions">
        <Link className="secondary" href={`/matches/${opp.id}`}>{opp.action?.label || "Open"}</Link>
      </div>
    </article>
  );
}
