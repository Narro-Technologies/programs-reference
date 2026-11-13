"use client";

import { introAccount, introIsOpen } from "@/lib/engagement";
import type { ResearchPart } from "@/lib/investor-research";
import type { AskType, IntroRecord, InvestorDetail } from "@/lib/types";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";

const ASKS: { id: AskType; label: string }[] = [
  { id: "investment_conversation", label: "Investment conversation" },
  { id: "advice", label: "Advice" },
  { id: "customer_pilot", label: "Customer pilot" },
  { id: "partnership", label: "Partnership" },
];

const STAGE_SCALE = ["Pre-seed", "Seed", "Series A", "Series B", "Growth", "Late stage"];

function rowOf(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" ? (value as Record<string, unknown>) : {};
}

function text(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

function percent(value: unknown): number | null {
  const number = Number(value);
  if (!Number.isFinite(number)) return null;
  return number > 0 && number <= 1 ? Math.round(number * 100) : Math.round(number);
}

function part(parts: ResearchPart[], name: string): ResearchPart | undefined {
  return parts.find((item) => item.part === name);
}

function fitScore(fit?: ResearchPart): number | null {
  const row = rowOf(fit?.raw);
  return percent(row.score ?? row.percent ?? rowOf(row.fit).score);
}

function factors(fit?: ResearchPart): { name: string; score: number; source?: string; share?: string }[] {
  const row = rowOf(fit?.raw);
  const list = Array.isArray(row.factors) ? row.factors : Array.isArray(row.components) ? row.components : [];
  return list.flatMap((item) => {
    const factor = rowOf(item);
    const name = text(factor.name) || text(factor.label);
    const score = percent(factor.score ?? factor.value);
    if (!name || score == null) return [];
    return [{ name, score, source: text(factor.source) || text(factor.basis), share: text(factor.share) || text(factor.weight_label) }];
  });
}

type PostCard = { title: string; body?: string; when?: string; source?: string; url?: string; tags: string[]; note?: string };

function postsOf(posts?: ResearchPart): PostCard[] {
  const row = rowOf(posts?.raw);
  const list = Array.isArray(row.data) ? row.data : [];
  if (!list.length) {
    return (posts?.items ?? []).map((item) => ({ title: item.title, body: item.detail, when: item.meta, tags: [] }));
  }
  return list.flatMap((item) => {
    const post = rowOf(item);
    const title = text(post.title) || text(post.name) || text(post.text);
    if (!title) return [];
    const tags = Array.isArray(post.tags) ? post.tags.map((tag) => text(rowOf(tag).label) || text(tag)).filter((tag): tag is string => Boolean(tag)) : [];
    return [{
      title,
      body: text(post.body) || text(post.excerpt) || text(post.summary),
      when: text(post.published_at) || text(post.date),
      source: text(post.source) || text(post.channel),
      url: text(post.url),
      tags,
      note: text(post.relevance) || text(post.why),
    }];
  });
}

export function InvestorRecord({ id, company }: { id: string; company: string }) {
  const [investor, setInvestor] = useState<InvestorDetail | null>(null);
  const [error, setError] = useState("");
  const [parts, setParts] = useState<ResearchPart[]>([]);
  const [posts, setPosts] = useState<ResearchPart | null>(null);
  const [intro, setIntro] = useState<IntroRecord | null>(null);
  const [interest, setInterest] = useState("");
  const [ask, setAsk] = useState<AskType>("investment_conversation");
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let stop = false;
    void fetch(`/api/investors/${id}`).then(async (response) => {
      const body = (await response.json()) as { data?: InvestorDetail; message?: string };
      if (stop) return;
      if (!response.ok || !body.data) setError(body.message || "That investor did not open.");
      else {
        setInvestor(body.data);
        const line = body.data.opening_line?.trim() ?? "";
        setMessage(line.length >= 20 ? line : `We would value a short introduction to ${body.data.name}${body.data.firm ? ` at ${body.data.firm}` : ""}.`);
      }
    });
    void fetch(`/api/investors/${id}/research?part=reads`).then(async (response) => {
      const body = (await response.json()) as { data?: { parts?: ResearchPart[] } };
      if (!stop) setParts(body.data?.parts ?? []);
    });
    void fetch(`/api/investors/${id}/research?part=posts`).then(async (response) => {
      const body = (await response.json()) as { data?: ResearchPart };
      if (!stop && body.data) setPosts(body.data);
    });
    void fetch("/api/intros").then(async (response) => {
      const body = (await response.json()) as { data?: IntroRecord[] };
      if (stop) return;
      const match = (body.data ?? []).find((item) => item.target_ref === id);
      setIntro(match ?? null);
    });
    return () => {
      stop = true;
    };
  }, [id]);

  const fit = part(parts, "fit");
  const topics = part(parts, "topics");
  const interests = part(parts, "interests");
  const activity = part(parts, "activity");
  const similar = part(parts, "similar");
  const score = fitScore(fit);
  const bars = factors(fit);
  const postCards = useMemo(() => postsOf(posts ?? undefined).filter((post) => !interest || `${post.title} ${post.body ?? ""} ${post.tags.join(" ")}`.toLowerCase().includes(interest.toLowerCase())), [posts, interest]);
  const account = introAccount(intro ?? undefined);
  const holdsUp = (fit?.items ?? []).filter((item) => item.meta?.startsWith("Fits") || !item.meta?.startsWith("Gap"));
  const holdsDown = (fit?.items ?? []).filter((item) => item.meta?.startsWith("Gap"));
  const profileBits = [investor?.bio, investor?.thesis, investor?.website, investor?.cheque_range, investor?.fund_size, ...(investor?.stages ?? []).map((item) => item.label), ...(investor?.sectors ?? []).map((item) => item.label), ...(investor?.portfolio ?? [])].filter(Boolean).length;

  async function requestIntro() {
    if (!investor) return;
    setPending("intro");
    setError("");
    const response = await fetch("/api/intros", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ target_ref: investor.id, ask_type: ask, message }),
    });
    const body = (await response.json()) as { data?: IntroRecord; message?: string };
    setPending("");
    if (!response.ok) {
      setError(body.message || "The introduction was not requested.");
      return;
    }
    setIntro(body.data ?? intro);
    setNotice("Introduction requested. This person stays closed until it is accepted, declined, or withdrawn.");
  }

  async function withdraw() {
    if (!intro) return;
    setPending("withdraw");
    const response = await fetch(`/api/intros/${intro.id}/withdraw`, { method: "POST" });
    const body = (await response.json()) as { data?: IntroRecord; message?: string };
    setPending("");
    if (!response.ok) setError(body.message || "That introduction could not be withdrawn.");
    else setIntro(body.data ?? { ...intro, withdrawable: false, status: "withdrawn", status_label: "Withdrawn", base_status: "withdrawn" });
  }

  if (!investor && !error) return <p className="quiet">Opening the investor…</p>;
  if (!investor) return <p className="error">{error}</p>;

  const initials = investor.name.split(" ").slice(0, 2).map((part) => part[0]).join("");
  const stageLabels = new Set((investor.stages ?? []).map((item) => item.label.toLowerCase()));
  const pulseMissing = parts.length > 0 && parts.every((item) => !item.ok);

  return (
    <div className="irec">
      <Link href="/investors" className="text-link">← Investors</Link>
      <header className="panel irec-head">
        <span className="irec-avatar">{initials}</span>
        <div>
          <h1 style={{ fontSize: 32, margin: 0 }}>{investor.name}</h1>
          <p className="quiet">{[investor.role, investor.firm].filter(Boolean).join(", ") || "An investor on this founder’s list."}</p>
          <div className="badges">
            <span className="badge">{investor.investor_type?.label ?? "Investor"}</span>
            <span className="badge" data-fill="true">Tier {investor.tier.code}</span>
            <span className="status-chip" data-open={intro && introIsOpen(intro) ? "true" : undefined}>{intro ? account.title : investor.status.label}</span>
          </div>
        </div>
      </header>

      <div className="irec-grid">
        <div className="irec-main">
          <section className="panel">
            <div className="irec-split">
              <div>
                <p className="kicker">Research pulse</p>
                <h2>{posts?.ok ? `${postCards.length} post${postCards.length === 1 ? "" : "s"} on record` : "Posts and topics sit here"}</h2>
                <ul className="steps">
                  <li>{topics?.ok ? `${topics.items.length} topics over the last 90 days, from GET /topics.` : "Topics come from GET /topics. They stay empty until research is on."}</li>
                  <li>{activity?.ok && activity.items[0] ? `Latest activity: ${activity.items[0].title}` : "Activity comes from GET /activity."}</li>
                  <li>{profileBits} fields on the profile, from GET /me/investors/{id}.</li>
                </ul>
              </div>
              <p className="quiet">{investor.last_verified?.date ? `Profile checked ${investor.last_verified.date}` : "No research date yet"}</p>
            </div>
            <div className="irec-counts">
              <span>{posts?.ok ? `${posts.items.length} own posts` : "Posts"}</span>
              <span>{topics?.ok ? `${topics.items.length} topics` : "Topics"}</span>
              <span>{profileBits} on their profile</span>
              <span>{similar?.ok ? `${similar.items.length} comparables` : "Comparables"}</span>
            </div>
            {pulseMissing ? <p className="quiet">These reads are not on the API this key is calling yet. A test key fills them once the calls are live.</p> : null}
          </section>

          <section className="panel">
            <div className="irec-fit">
              <div className="fit-ring" style={{ ["--p" as string]: score ?? 0 }}>
                <span>{score == null ? "—" : `${score}%`}</span>
              </div>
              <div>
                <h2>{score == null ? "Narro fit" : `${score}% Narro fit`}</h2>
                <div className="badges">
                  <span className="badge">Tier {investor.tier.code}</span>
                  <span className="badge">{investor.tier.legend || investor.tier.label}</span>
                </div>
                <p className="quiet">{fit?.ok ? "This score is GET /fit. It is separate from the match tier on the list." : fit?.message || "GET /fit explains why they fit this founder, and what holds the score down."}</p>
              </div>
            </div>
            <div className="stage-track" aria-label="Stages">
              {STAGE_SCALE.map((stage) => (
                <span key={stage} data-on={stageLabels.has(stage.toLowerCase()) || [...stageLabels].some((label) => label.includes(stage.toLowerCase()))}>{stage}</span>
              ))}
            </div>
            <div className="irec-evidence">
              {(investor.stages ?? []).slice(0, 1).map((item) => <article key={item.code}><b>{item.label}</b><span>Stage they say they back</span></article>)}
              {investor.cheque_range || investor.typical_cheque ? <article><b>{investor.typical_cheque || investor.cheque_range}</b><span>Cheque size</span></article> : null}
              {(investor.sectors ?? []).slice(0, 1).map((item) => <article key={item.code}><b>{item.label}</b><span>Industry</span></article>)}
              {investor.last_post_at ? <article><b>{investor.last_post_at.slice(0, 10)}</b><span>Last post</span></article> : null}
            </div>
          </section>

          <section className="panel">
            <h2>How this fit is built</h2>
            <div className="irec-split">
              <div>
                <h3>What holds it up</h3>
                {holdsUp.length ? holdsUp.map((item) => <p key={item.title}>{item.title}</p>) : <p className="quiet">Reasons arrive on GET /fit.</p>}
              </div>
              <div>
                <h3>What holds it down</h3>
                {holdsDown.length ? holdsDown.map((item) => <p key={item.title}>{item.title}</p>) : <p className="quiet">{fit?.ok ? "Nothing was returned as a gap." : "Gaps arrive on GET /fit."}</p>}
              </div>
            </div>
            {bars.map((factor) => (
              <div className="factor" key={factor.name}>
                <div>
                  <b>{factor.name}</b>
                  {factor.source ? <span className="sub"> {factor.source}</span> : null}
                  <div className="factor-bar"><i style={{ width: `${Math.max(0, Math.min(100, factor.score))}%` }} /></div>
                </div>
                <b>{factor.score}</b>
              </div>
            ))}
          </section>

          <section className="panel">
            <h2>Signals about {investor.name}</h2>
            <p className="quiet">News is on the profile. The timeline is GET /activity. Other people’s posts that mention them are not included.</p>
            {(investor.recent_deals ?? []).map((item) => <p key={item.company}>{item.company}{item.year ? `, ${item.year}` : ""}{item.stage ? <span className="sub"> {item.stage.label}</span> : null}</p>)}
            {(investor.news ?? []).map((item) => <p key={item.title}>{item.title}{item.date ? <span className="sub"> {item.date.slice(0, 10)}</span> : null}</p>)}
            {(activity?.items ?? []).map((item) => <p key={item.title}>{item.title}{item.meta ? <span className="sub"> {item.meta}</span> : null}</p>)}
            {!investor.news?.length && !activity?.items.length ? <p className="quiet">{activity?.message || "No signals yet."}</p> : null}
          </section>

          <section className="panel" id="opener">
            <h2>What to say</h2>
            <p>{message}</p>
            <div className="actions">
              <button className="secondary" type="button" onClick={() => void navigator.clipboard.writeText(message)}>Copy line</button>
              <a className="secondary" href="#intro">Use as the intro note</a>
            </div>
            <p className="quiet">The line is counted from their profile and, when posts exist, from what they wrote. Nothing is sent until you request the introduction.</p>
          </section>

          <section className="panel">
            <h2>Their posts {posts?.ok ? posts.items.length : ""}</h2>
            <p className="quiet">What they wrote themselves, newest first. GET /posts. Articles and video are GET /content, loaded with the same shape when you need them.</p>
            {interest ? <p className="quiet">Filtered to {interest}.</p> : null}
            {posts && !posts.ok ? <p className="quiet">{posts.message}</p> : null}
            {postCards.map((post) => (
              <article className="post-card" key={post.title}>
                <p className="sub">{[post.source, post.when?.slice(0, 10)].filter(Boolean).join(" · ")}</p>
                <h3>{post.title}</h3>
                {post.body ? <p>{post.body}</p> : null}
                <div className="badges">{post.tags.map((tag) => <span className="badge" key={tag}>{tag}</span>)}</div>
                {post.note ? <p className="quiet">{post.note}</p> : null}
                {post.url ? <a href={post.url}>Original</a> : null}
              </article>
            ))}
          </section>

          <section className="panel">
            <div className="irec-split">
              <div>
                <h2>What they care about</h2>
                <div className="bubbles">
                  {(interests?.items.length ? interests.items : (investor.interests ?? []).map((title) => ({ title, detail: undefined, meta: undefined }))).map((item) => (
                    <button key={item.title} type="button" className="bubble" data-on={interest === item.title} onClick={() => setInterest(interest === item.title ? "" : item.title)}>
                      {item.title}
                    </button>
                  ))}
                </div>
                <p className="quiet">{interests?.ok ? "Weighted interests from GET /interests. Press one to filter the posts already loaded." : interests?.message || "Interests arrive on GET /interests."}</p>
              </div>
              <div>
                <h2>On their profile</h2>
                {investor.headline ? <p><b>Headline</b><br />{investor.headline}</p> : null}
                {investor.role || investor.firm ? <p><b>Role</b><br />{[investor.role, investor.firm].filter(Boolean).join(", ")}</p> : null}
                {(investor.roles ?? []).map((role) => <p key={role.title}><b>{role.title}</b><br />{[role.org, role.since].filter(Boolean).join(" · ")}</p>)}
                {!investor.headline && !investor.role && !investor.roles?.length ? <p className="quiet">Role, employer, and headline are fields on GET /me/investors/{id}.</p> : null}
              </div>
            </div>
          </section>

          <section className="panel">
            <h2>Background</h2>
            <p className="sub">What they say they back</p>
            <div className="badges">
              {[...(investor.sectors ?? []), ...(investor.stages ?? [])].map((item) => <span className="badge" key={item.code}>{item.label}</span>)}
            </div>
            {(investor.education ?? []).map((item) => <p key={item.school}><b>{item.school}</b>{item.credential ? <span className="sub"> {item.credential}</span> : null}</p>)}
          </section>

          <section className="panel">
            <h2>Profile</h2>
            <p><b>{[investor.role, investor.firm].filter(Boolean).join(", ") || investor.name}</b></p>
            <p className="quiet">{[investor.geography?.city, investor.geography?.region_label, investor.geography?.country_label].filter(Boolean).join(", ") || "City is the finest location this page shows."}</p>
            {investor.website ? <p><a href={investor.website}>Website</a></p> : null}
            {investor.bio ? <p>{investor.bio}</p> : <p className="quiet">About is the bio on the investor profile, with contact details already removed.</p>}
            {investor.thesis ? <p>{investor.thesis}</p> : null}
            <p><b>Stages</b> {(investor.stages ?? []).map((item) => item.label).join(", ") || "—"}</p>
            <p><b>Sectors</b> {(investor.sectors ?? []).map((item) => item.label).join(", ") || "—"}</p>
            <p><b>Regions</b> {(investor.regions ?? []).join(", ") || investor.geography?.country_label || "—"}</p>
            <div className="badges">{(investor.portfolio ?? []).map((name) => <span className="badge" key={name}>{name}</span>)}</div>
          </section>

          <section className="panel">
            <h2>Funding and financials</h2>
            <p><b>Cheque</b> {investor.typical_cheque || investor.cheque_range || "—"}</p>
            <p><b>Fund size</b> {investor.fund_size || "—"}</p>
            <p><b>Founded</b> {investor.founding_year || "—"}</p>
            <p><b>Investments</b> {investor.investment_count ?? "—"}</p>
            <p className="quiet">Source: the investor profile. Street, postal code, and map location are not on this page.</p>
          </section>
        </div>

        <aside className="irec-rail">
          <section className="panel" id="intro">
            <h2>Get a warm introduction to {investor.name}</h2>
            <p className="quiet">{account.detail}</p>
            {account.blocked ? (
              intro?.withdrawable ? <button className="secondary" type="button" disabled={Boolean(pending)} onClick={() => void withdraw()}>Withdraw request</button> : null
            ) : (
              <>
                <label className="field">What you are asking for
                  <select value={ask} onChange={(event) => setAsk(event.target.value as AskType)}>
                    {ASKS.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
                  </select>
                </label>
                <label className="field">Note
                  <textarea className="note" value={message} onChange={(event) => setMessage(event.target.value)} />
                </label>
                <button className="primary" type="button" disabled={Boolean(pending) || message.trim().length < 20} onClick={() => void requestIntro()}>
                  Request introduction
                </button>
              </>
            )}
            <p className="quiet">Narro checks the request, you confirm it here, and only then is it placed.</p>
            {notice ? <p className="ok">{notice}</p> : null}
            {error ? <p className="error">{error}</p> : null}
          </section>

          <section className="panel">
            <h2>Ways in</h2>
            <p>{investor.warm_intro_available ? "A warm introduction is available." : "No verified path yet."}</p>
            <div className="ways">
              <span>You</span>
              <span data-gap={!investor.warm_intro_available}>{investor.firm?.slice(0, 2).toUpperCase() || "—"}</span>
              <span>{initials}</span>
            </div>
            <p className="quiet">{company} to {investor.name}. The path itself is drawn on Network.</p>
          </section>

          <section className="panel">
            <h2>Risks and diligence</h2>
            {holdsDown.length ? holdsDown.map((item) => <p key={item.title}>{item.title}</p>) : <p>Nothing flagged on record. Check their site before you decide.</p>}
          </section>

          <section className="panel">
            <h2>Similar on your list</h2>
            {(similar?.items ?? []).map((item) => <p key={item.title}>{item.title}{item.detail ? <span className="quiet"> {item.detail}</span> : null}</p>)}
            {!similar?.items.length ? <p className="quiet">{similar?.message || "GET /similar returns other investors already on this founder’s list."}</p> : null}
          </section>
        </aside>
      </div>
    </div>
  );
}
