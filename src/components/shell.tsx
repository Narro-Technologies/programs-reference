"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { NAV, PROGRAM_NAV } from "@/lib/nav";
import type { Seat } from "@/lib/types";

export function Shell({ seat, children }: { seat: Seat; children: React.ReactNode }) {
  const pathname = usePathname();

  async function signOut() {
    await fetch("/api/session", { method: "DELETE" });
    window.location.href = "/";
  }

  return (
    <>
      <header className="app-header">
        <div className="header-row">
          <div className="brand">
            <span className="mark">N</span>
            <div>
              <div className="brand-name">Partner API v2 demo</div>
              <div className="brand-sub">Sandbox data only. Fictional companies and people.</div>
            </div>
          </div>
          <div className="header-tools">
            <span className="avatar" aria-hidden="true">{seat.initials}</span>
            <span>{seat.name}</span>
            <button className="sign-out" type="button" onClick={signOut}>Sign out</button>
          </div>
        </div>
        <div className="nav-groups">
        <nav className="nav-row" aria-label="Demo screens">
          {NAV.map((item) => (
            <Link key={item.href} href={item.href} className="nav-link" data-active={pathname?.startsWith(item.href) ? "true" : "false"}>
              {item.label}
            </Link>
          ))}
        </nav>
        <nav className="nav-row" data-group="program" aria-label="Program screens">
          {PROGRAM_NAV.map((item) => (
            <Link key={item.href} href={item.href} className="nav-link" data-active={pathname?.startsWith(item.href) ? "true" : "false"}>
              {item.label}
            </Link>
          ))}
        </nav>
        </div>
      </header>
      <main className="page">{children}</main>
    </>
  );
}
