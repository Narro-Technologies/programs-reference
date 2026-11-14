"use client";

import type { Actor, Founder } from "@/lib/types";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";

type Counts = { investors: number; customers: number; pipeline: number; openIntros: number };

export function Shell({
  actor,
  founder,
  roster,
  children,
}: {
  actor: Actor;
  founder: Founder | null;
  roster: Founder[];
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [counts, setCounts] = useState<Counts>({ investors: 0, customers: 0, pipeline: 0, openIntros: 0 });
  const [welcome, setWelcome] = useState(false);
  const [mode, setMode] = useState<"sample" | "live" | "">("");

  useEffect(() => {
    let stop = false;
    async function load() {
      const response = await fetch("/api/bootstrap");
      if (!response.ok) return;
      const body = (await response.json()) as { counts: Counts; mode: "sample" | "live" };
      if (!stop) {
        setCounts(body.counts);
        setMode(body.mode);
      }
    }
    void load();
    const onRefresh = () => void load();
    window.addEventListener("portal:refresh", onRefresh);
    return () => {
      stop = true;
      window.removeEventListener("portal:refresh", onRefresh);
    };
  }, [founder?.email]);

  async function preview(email: string) {
    await fetch("/api/session", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: actor.email, previewEmail: email }),
    });
    router.refresh();
    window.dispatchEvent(new Event("portal:refresh"));
  }

  async function signOut() {
    await fetch("/api/session", { method: "DELETE" });
    window.location.href = "/";
  }

  const workspace = [
    { href: "/overview", label: "Overview" },
    { href: "/investors", label: "Investors", count: counts.investors },
    { href: "/customers", label: "Customers", count: counts.customers },
    { href: "/pipeline", label: "Pipeline", count: counts.openIntros || counts.pipeline || undefined },
    { href: "/ask", label: "Ask" },
    { href: "/ask-narro", label: "Ask Narro" },
    { href: "/modules", label: "Modules" },
    { href: "/profile", label: "Profile" },
  ];
  const program = [
    { href: "/onboarding", label: "Onboarding" },
    { href: "/matches", label: "Matches" },
    { href: "/network", label: "Network" },
    { href: "/events", label: "Events" },
    { href: "/records", label: "Records" },
    { href: "/rounds", label: "Rounds" },
    { href: "/intake", label: "Intake" },
    { href: "/roster", label: "Roster" },
    { href: "/deliverables", label: "Deliverables" },
    { href: "/webhooks", label: "Webhooks" },
    { href: "/billing", label: "Billing" },
    { href: "/resources", label: "Resources" },
    { href: "/connect", label: "Connect" },
  ];

  return (
    <>
      <header className="app-header">
        <div className="header-row">
          <div className="brand">
            <span className="mark">Ex</span>
            <span>
              <span className="brand-name">Reference</span>
              <span className="brand-sub" style={{ display: "block" }}>Programs API example</span>
            </span>
          </div>
          <div className="header-tools">
            {actor.role === "incubator" ? (
              <>
                <span className="preview-label">View as</span>
                <select
                  className="preview-select"
                  aria-label="View as"
                  value={founder?.email ?? ""}
                  onChange={(event) => void preview(event.target.value)}
                >
                  {roster.map((item) => (
                    <option key={item.email} value={item.email}>
                      {String(item.index).padStart(2, "0")} · {item.name}, {item.company}
                    </option>
                  ))}
                </select>
              </>
            ) : (
              <span className="sub">{founder?.company}</span>
            )}
            <span className="avatar" title={actor.name}>{actor.initials}</span>
            <button className="sign-out" type="button" onClick={() => void signOut()}>
              Sign out <span aria-hidden>↗</span>
            </button>
          </div>
        </div>
        <nav className="nav-groups" aria-label="Portal">
          <div className="nav-row">
            {workspace.map((link) => (
              <Link key={link.href} href={link.href} className="nav-link" data-active={pathname === link.href}>
                {link.label}
                {link.count ? <span className="count">{link.count}</span> : null}
              </Link>
            ))}
          </div>
          <div className="nav-row" data-group="program">
            {program.map((link) => (
              <Link key={link.href} href={link.href} className="nav-link" data-active={pathname === link.href}>
                {link.label}
              </Link>
            ))}
          </div>
        </nav>
      </header>
      {founder ? (
        <div className="banner">
          <div className="banner-inner">
            <div>
              <span className="banner-kicker">Module 04</span>
              Welcome, {founder.firstName}. The list for {founder.company} is ready.
              {mode === "sample" ? " Sample data." : ""}
            </div>
            <button type="button" onClick={() => setWelcome((open) => !open)} aria-expanded={welcome}>
              {welcome ? "Hide welcome" : "Show welcome"} ▾
            </button>
          </div>
          {welcome ? (
            <p className="banner-more">
              {founder.raising
                ? `${founder.company} is raising. Start with tier A, and only ask for an introduction when you are ready to take the meeting.`
                : `${founder.company} is not raising. These are relationships to warm gently, long before you need them. Focus: ${founder.focus}.`}
            </p>
          ) : null}
        </div>
      ) : null}
      <div className="page">{children}</div>
    </>
  );
}
