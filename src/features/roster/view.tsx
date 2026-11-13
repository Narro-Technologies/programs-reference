"use client";

import { FeatureFrame, Split, postFeature } from "@/features/feature-frame";
import { useState } from "react";

export function RosterView({ email, memberId }: { email: string; memberId: string }) {
  const [codeId, setCodeId] = useState("");
  const [pending, setPending] = useState("");

  function go(action: string, extra: Record<string, unknown>, report: (data: unknown) => void, fail: (error: unknown) => void) {
    setPending(action);
    postFeature("/api/roster", action, extra).then(report).catch(fail).finally(() => setPending(""));
  }

  return (
    <FeatureFrame
      kicker="Roster"
      title="Roster row, details, and access codes"
      lede={`These calls use the partner key. Update sends only ${email} (${memberId}), not the rest of the cohort. Issue returns a code once. Revoke needs that code id.`}
      files={["src/features/roster/server.ts", "src/features/roster/view.tsx", "src/app/api/roster/route.ts"]}
      endpoints={["PUT /cohorts/current/roster", "PATCH /cohorts/current/founders/{founder_id}", "POST /cohorts/current/codes:issue", "POST /codes/{id}:revoke"]}
    >
      {(report, fail) => (
        <Split
          main={
            <>
              <h2>This seat</h2>
              <p className="quiet">{email}</p>
              <p className="quiet">Member {memberId}. Updating the roster sends only this seat, not the rest of the cohort.</p>
              <p className="quiet">{codeId ? `Code ${codeId} can be revoked.` : "Revoke stays closed until a code is issued."}</p>
            </>
          }
          side={
            <>
              <h2>Roster and codes</h2>
          <div className="actions">
            <button className="primary" type="button" disabled={Boolean(pending)} onClick={() => go("upsert", {}, report, fail)}>Update this seat</button>
            <button className="secondary" type="button" disabled={Boolean(pending)} onClick={() => go("details", {}, report, fail)}>Send details</button>
            <button className="secondary" type="button" disabled={Boolean(pending)} onClick={() => {
              setPending("issue");
              postFeature("/api/roster", "issue").then((data) => {
                report(data);
                const row = data && typeof data === "object" ? data as Record<string, unknown> : {};
                const nested = row.code && typeof row.code === "object" ? row.code as Record<string, unknown> : row;
                const next = String(nested.id ?? row.id ?? "");
                if (next) setCodeId(next);
              }).catch(fail).finally(() => setPending(""));
            }}>Issue a one-day code</button>
          </div>
          <p className="quiet">{codeId ? `Code ${codeId} can be revoked.` : "Revoke stays closed until a code is issued."}</p>
          <div className="field" style={{ marginTop: 12 }}><label htmlFor="code">Code id</label><input id="code" value={codeId} onChange={(event) => setCodeId(event.target.value)} placeholder="cde_…" /></div>
          <div className="actions"><button className="secondary" type="button" disabled={Boolean(pending) || !codeId} onClick={() => go("revoke", { id: codeId }, report, fail)}>Revoke code</button></div>
            </>
          }
        />
      )}
    </FeatureFrame>
  );
}
