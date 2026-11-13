"use client";

import { useEngagement } from "@/components/use-engagement";
import { introAccount, introIsOpen } from "@/lib/engagement";
import { placeLine } from "@/lib/format";
import type { CustomerSummary } from "@/lib/types";
import { useEffect, useState } from "react";

export function CustomersBoard() {
  const [rows, setRows] = useState<CustomerSummary[]>([]);
  const [error, setError] = useState("");
  const [pending, setPending] = useState("");
  const engagement = useEngagement();

  async function load() {
    const response = await fetch("/api/customers");
    const body = (await response.json()) as { data?: CustomerSummary[]; message?: string };
    if (!response.ok) setError(body.message || "Customer targets did not load.");
    else setRows(body.data ?? []);
  }

  useEffect(() => {
    void load();
    const onRefresh = () => void load();
    window.addEventListener("portal:refresh", onRefresh);
    return () => window.removeEventListener("portal:refresh", onRefresh);
  }, []);

  async function ask(row: CustomerSummary) {
    const intro = engagement.byTarget.get(row.id);
    if (intro && introIsOpen(intro)) return;
    setPending(row.id);
    setError("");
    const response = await fetch("/api/intros", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        target_ref: row.id,
        ask_type: "customer_pilot",
        message: `We would like a short introduction to ${row.name} at ${row.firm ?? "their company"} about a pilot.`,
      }),
    });
    const body = (await response.json()) as { message?: string };
    setPending("");
    if (!response.ok) setError(body.message || "The request did not send.");
    else {
      window.dispatchEvent(new Event("portal:refresh"));
      void load();
    }
  }

  async function withdraw(id: string) {
    setPending(id);
    setError("");
    const response = await fetch(`/api/intros/${id}/withdraw`, { method: "POST" });
    const body = (await response.json()) as { message?: string };
    setPending("");
    if (!response.ok) setError(body.message || "That introduction could not be withdrawn.");
    else window.dispatchEvent(new Event("portal:refresh"));
  }

  return (
    <>
      <p className="kicker">Customers</p>
      <h1>Buyers to approach with care</h1>
      <p className="lede">These are customer targets on the same founder list. A request stays on the row until Narro accepts or declines it. A second request to the same buyer is closed while that one is open.</p>
      <p className="quiet">
        {engagement.summary.open} of {engagement.summary.openCap} introductions are open
        {" · "}
        {engagement.summary.window} of {engagement.summary.windowCap} used in the last 30 days.
      </p>
      {error || engagement.error ? <p className="error">{error || engagement.error}</p> : null}
      <div className="meta-row"><span>Showing {rows.length}</span></div>
      <div className="table-card">
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Name and company</th>
                <th>Tier</th>
                <th>Sectors</th>
                <th>Geography</th>
                <th>Warm intro</th>
                <th>Status</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const geo = placeLine(row.geography);
                const intro = engagement.byTarget.get(row.id);
                const account = introAccount(intro);
                return (
                  <tr key={row.id}>
                    <td>
                      <div className="person">{row.name}</div>
                      <div className="sub">{[row.role, row.firm].filter(Boolean).join(" · ")}</div>
                      <p className="why-copy">{row.why_matched}</p>
                      {intro ? <p className="sub">{account.detail}</p> : null}
                    </td>
                    <td><span className="tier" data-tier={row.tier.code}>{row.tier.code}</span></td>
                    <td>{row.sectors?.map((item) => item.label).join(", ")}</td>
                    <td>{geo.primary}<div className="sub">{geo.secondary}</div></td>
                    <td>{row.warm_intro_available ? row.intro_path || "Ready" : "No path yet"}</td>
                    <td><span className="status-chip" data-open={account.blocked ? "true" : undefined}>{intro ? account.title : row.status.label}</span></td>
                    <td>
                      {account.blocked && intro?.withdrawable ? (
                        <button className="secondary" type="button" disabled={pending === intro.id} onClick={() => void withdraw(intro.id)}>
                          Withdraw
                        </button>
                      ) : (
                        <button className="secondary" type="button" disabled={account.blocked || pending === row.id || !engagement.summary.canRequest} onClick={() => void ask(row)}>
                          {account.blocked ? account.title : pending === row.id ? "Requesting" : "Request intro"}
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}
