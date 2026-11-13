"use client";

import { InvestorResearch } from "@/components/investor-research";
import { introAccount, introIsOpen } from "@/lib/engagement";
import type { AskType, IntroRecord, InvestorDetail } from "@/lib/types";
import { useEffect, useRef, useState } from "react";

const ASKS: { id: AskType; label: string }[] = [
  { id: "investment_conversation", label: "Investment conversation" },
  { id: "advice", label: "Advice" },
  { id: "customer_pilot", label: "Customer pilot" },
  { id: "partnership", label: "Partnership" },
];

function verified(date?: string): string {
  if (!date) return "Last verified by Narro";
  const [year, month, day] = date.split("-").map(Number);
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  if (!year || !month || !day) return "Last verified by Narro";
  return `Last verified ${day} ${months[month - 1]} ${year} by Narro`;
}

function defaultNote(investor: InvestorDetail): string {
  const line = investor.opening_line?.trim() ?? "";
  if (line.length >= 20) return line;
  const firm = investor.firm ? ` at ${investor.firm}` : "";
  return `We would value a short introduction to ${investor.name}${firm}.`;
}

export function InvestorDrawer({
  investor,
  intro,
  mode,
  onClose,
  onChanged,
}: {
  investor: InvestorDetail;
  intro: IntroRecord | null;
  mode: "sample" | "live";
  onClose: () => void;
  onChanged: () => void;
}) {
  const [ask, setAsk] = useState<AskType>("investment_conversation");
  const [message, setMessage] = useState(defaultNote(investor));
  const [copied, setCopied] = useState(false);
  const [pending, setPending] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const place = investor.location ?? investor.geography;
  const where = [place?.city, place?.region_label].filter(Boolean).join(", ");
  const account = introAccount(intro ?? undefined);
  const changedRef = useRef(onChanged);
  changedRef.current = onChanged;

  useEffect(() => {
    setMessage(defaultNote(investor));
    setNotice("");
    setError("");
  }, [investor.id]);

  useEffect(() => {
    if (!intro?.id || !introIsOpen(intro)) return;
    const id = intro.id;
    const status = intro.status;
    const timer = window.setInterval(() => {
      void fetch(`/api/intros/${id}`).then(async (response) => {
        const body = (await response.json()) as { data?: { status?: string } };
        if (response.ok && body.data?.status && body.data.status !== status) changedRef.current();
      });
    }, 12_000);
    return () => window.clearInterval(timer);
  }, [intro]);

  async function requestIntro() {
    setPending("intro");
    setError("");
    setNotice("");
    const response = await fetch("/api/intros", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ target_ref: investor.id, ask_type: ask, message }),
    });
    const body = (await response.json()) as { message?: string };
    setPending("");
    if (!response.ok) {
      setError(body.message || "The introduction was not requested.");
      return;
    }
    setNotice(investor.warm_intro_available ? "Introduction requested. This person stays closed until Narro accepts or declines it." : "Path requested. This person stays closed until Narro accepts or declines it.");
    onChanged();
  }

  async function withdraw() {
    if (!intro) return;
    setPending("withdraw");
    setError("");
    const response = await fetch(`/api/intros/${intro.id}/withdraw`, { method: "POST" });
    const body = (await response.json()) as { message?: string };
    setPending("");
    if (!response.ok) {
      setError(body.message || "That introduction could not be withdrawn.");
      return;
    }
    setNotice("Withdrawn. You can request this person again.");
    onChanged();
  }

  async function markContacted() {
    setPending("status");
    setError("");
    const response = await fetch("/api/pipeline", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ target_ref: investor.id, status: "meeting_booked" }),
    });
    const body = (await response.json()) as { message?: string };
    setPending("");
    if (!response.ok) {
      setError(body.message || "The status did not update.");
      return;
    }
    setNotice("Meeting booked.");
    onChanged();
  }

  async function copyLine() {
    const line = investor.opening_line || message;
    if (!line) return;
    await navigator.clipboard.writeText(line);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  }

  return (
    <>
      <button className="overlay" aria-label="Close investor" onClick={onClose} />
      <aside className="drawer" role="dialog" aria-modal="true" aria-labelledby="investor-title">
        <div className="drawer-top">
          <div className="badges">
            <span className="badge">{investor.investor_type?.label ?? "Investor"}</span>
            <span className="badge" data-fill="true">Tier {investor.tier.code}</span>
          </div>
          <button className="close-x" type="button" onClick={onClose} aria-label="Close">×</button>
        </div>
        <h2 id="investor-title" style={{ fontSize: 34, letterSpacing: "-0.045em", margin: "4px 0 4px" }}>{investor.name}</h2>
        <p className="quiet">{[investor.role, investor.firm].filter(Boolean).join(", ")}</p>

        <h3 className="section-label">Why this match</h3>
        <p style={{ marginTop: 0 }}>{investor.why_matched}</p>
        {investor.bio ? <p>{investor.bio}</p> : null}
        {investor.thesis ? <p className="quiet">{investor.thesis}</p> : null}

        <h3 className="section-label">Enriched contact</h3>
        {mode === "sample" && investor.masked_contact ? (
          <>
            <div className="contact-list">
              <div className="contact-row"><span>Email</span><b>{investor.masked_contact.email}</b></div>
              <div className="contact-row"><span>LinkedIn</span><b>{investor.masked_contact.linkedin}</b></div>
              <div className="contact-row"><span>Phone</span><b>{investor.masked_contact.phone}</b></div>
              <div className="contact-row"><span>Location</span><b>{investor.masked_contact.location || where || "—"}</b></div>
            </div>
            <p className="verified">● {verified(investor.last_verified?.date)} · details masked in this preview</p>
          </>
        ) : (
          <p className="quiet">
            Narro keeps the email, phone, and LinkedIn. This portal can request an introduction. It does not receive the contact.
          </p>
        )}

        <h3 className="section-label">Investment profile</h3>
        <div className="profile-grid">
          <div><small>Cheque range</small><b>{investor.cheque_range ?? "—"}</b></div>
          <div><small>Stages</small><b>{investor.stages?.map((item) => item.label).join(", ") || "—"}</b></div>
          <div><small>Sectors</small><b>{investor.sectors?.map((item) => item.label).join(", ") || "—"}</b></div>
          <div><small>Warm intro</small><b>{investor.warm_intro_available ? investor.intro_path || investor.warm_intro_label || "Available" : "No path yet"}</b></div>
          <div><small>Typical cheque</small><b>{investor.typical_cheque ?? "—"}</b></div>
          <div><small>Fund size</small><b>{investor.fund_size ?? "—"}</b></div>
          <div><small>Founded</small><b>{investor.founding_year ?? "—"}</b></div>
          <div><small>Investments</small><b>{investor.investment_count ?? "—"}</b></div>
          <div><small>Regions</small><b>{investor.regions?.join(", ") || "—"}</b></div>
          <div><small>Last post</small><b>{investor.last_post_at ? investor.last_post_at.slice(0, 10) : "—"}</b></div>
        </div>
        {investor.website ? <p><a href={investor.website}>{investor.website.replace(/^https?:\/\//, "")}</a></p> : null}
        {investor.interests?.length ? <p className="quiet">Interests {investor.interests.join(", ")}</p> : null}
        {investor.portfolio?.length ? <p className="quiet">Portfolio {investor.portfolio.join(", ")}</p> : null}
        {investor.news?.map((item) => <p key={item.title} className="quiet">{item.title}{item.date ? `, ${item.date.slice(0, 10)}` : ""}</p>) }
        {investor.hosted_events?.map((item) => <p key={item.name} className="quiet">{item.name}{item.role ? ` · ${item.role}` : ""}</p>) }
        {investor.recent_deals?.length ? (
          <ul className="quiet">
            {investor.recent_deals.map((deal) => (
              <li key={`${deal.company}-${deal.year}`}>{deal.company}{deal.year ? `, ${deal.year}` : ""}</li>
            ))}
          </ul>
        ) : null}

        {mode === "live" ? <InvestorResearch id={investor.id} /> : null}

        <h3 className="section-label">Introduction</h3>
        <p style={{ marginTop: 0 }}>
          <span className="status-chip" data-open={account.blocked ? "true" : "false"}>{account.title}</span>
        </p>
        <p className="quiet">{account.detail}</p>
        {intro?.message ? <p className="quiet">“{intro.message}”</p> : null}
        {intro?.updated_at ? <p className="sub">Updated {intro.updated_at.slice(0, 16).replace("T", " ")}</p> : null}
        {intro?.expires_at ? <p className="sub">Open until {intro.expires_at.slice(0, 16).replace("T", " ")}</p> : null}

        {account.blocked ? (
          intro?.withdrawable ? (
            <div className="actions">
              <button className="secondary" type="button" onClick={() => void withdraw()} disabled={Boolean(pending)}>
                {pending === "withdraw" ? "Withdrawing" : "Withdraw request"}
              </button>
            </div>
          ) : null
        ) : (
          <>
            <div className="field" style={{ marginTop: 18 }}>
              <label htmlFor="ask">What you are asking for</label>
              <select id="ask" value={ask} onChange={(event) => setAsk(event.target.value as AskType)}>
                {ASKS.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
              </select>
            </div>
            <div className="field" style={{ marginTop: 10 }}>
              <label htmlFor="note">Note</label>
              <textarea id="note" className="note" value={message} onChange={(event) => setMessage(event.target.value)} />
              <span className="sub">{message.trim().length < 20 ? "At least 20 characters." : `${message.trim().length} characters`}</span>
            </div>
            <div className="actions">
              <button className="primary" type="button" onClick={() => void requestIntro()} disabled={Boolean(pending) || message.trim().length < 20}>
                {investor.warm_intro_available ? "Request a warm intro" : "Request a path"}
              </button>
              <button className="secondary" type="button" onClick={() => void copyLine()}>
                {copied ? "Copied" : "Copy opening line"}
              </button>
            </div>
          </>
        )}
        <button className="text-link" type="button" onClick={() => void markContacted()} disabled={Boolean(pending)}>
          Mark meeting booked
        </button>
        {error ? <p className="error">{error}</p> : null}
        {notice ? <p className="ok">{notice}</p> : null}
      </aside>
    </>
  );
}
