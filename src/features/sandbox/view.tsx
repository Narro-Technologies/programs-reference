"use client";

import { useState } from "react";
import { FeatureFrame, postFeature } from "@/features/feature-frame";

const STATUSES = ["in_review", "approved", "in_progress", "investor_accepted", "intro_made", "meeting_booked", "declined", "expired"];
const EVENT_TYPES = ["intro.status_changed", "founder.matches_ready", "founder.email", "pair.offered", "opportunity.offered", "round.status_changed", "document.review_ready"];

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {});
const str = (v: unknown): string => (v == null ? "" : String(v));

/** Screen 10: sandbox controls. Server-side these run only with the sandbox key; the key never reaches the browser. */
export function SandboxView() {
  const [workspace, setWorkspace] = useState<Obj | null>(null);
  const [introId, setIntroId] = useState("");
  const [to, setTo] = useState(STATUSES[0]);
  const [eventType, setEventType] = useState(EVENT_TYPES[0]);
  const [founderId, setFounderId] = useState("");
  const [confirmReset, setConfirmReset] = useState(false);
  const [busy, setBusy] = useState("");

  return (
    <FeatureFrame kicker="Screen 10" title="Sandbox" lede="Controls for the sandbox: reset its data, move an introduction through every status, and send a synthetic webhook event to your sandbox endpoints.">
      {(report, fail) => {
        async function call(action: string, extra: Obj = {}) {
          setBusy(action);
          try {
            const data = await postFeature("/api/sandbox", action, extra);
            if (action === "workspace") setWorkspace(obj(data));
            report(data);
          } catch (cause) {
            fail(cause);
          } finally {
            setBusy("");
          }
        }
        return (
          <>
            <section className="panel">
              <h2>Sandbox workspace</h2>
              <p className="note">What this sandbox key created lives here until it expires.</p>
              <button type="button" className="secondary" disabled={busy !== ""} onClick={() => call("workspace")}>{busy === "workspace" ? "Loading..." : "Show workspace"}</button>
              {workspace ? (
                <div className="stats">
                  <div className="stat"><span>Founders connected</span><strong>{str(workspace.founders)}</strong></div>
                  <div className="stat"><span>Expires</span><strong>{str(workspace.expires_at)}</strong></div>
                  <div className="stat"><span>Last used</span><strong>{str(workspace.last_used_at)}</strong></div>
                  <div className="stat"><span>Cohort</span><strong>{str(workspace.cohort_id)}</strong></div>
                </div>
              ) : null}
            </section>

            <section className="panel">
              <h2>Move an introduction</h2>
              <p className="note">Use an introduction id from the Matches or Statuses screens. Move it to each status in turn so reviewers see all of them.</p>
              <label className="field">Introduction id<input value={introId} onChange={(e) => setIntroId(e.target.value)} /></label>
              <label className="field">Move to
                <select value={to} onChange={(e) => setTo(e.target.value)}>{STATUSES.map((s) => <option key={s}>{s}</option>)}</select>
              </label>
              <button type="button" className="primary" disabled={busy !== "" || !introId.trim()} onClick={() => call("advance", { id: introId.trim(), to })}>{busy === "advance" ? "Moving..." : "Move introduction"}</button>
            </section>

            <section className="panel">
              <h2>Send a synthetic event</h2>
              <p className="note">The event is signed and queued for the sandbox endpoints only. The answer says how many endpoints it was queued for.</p>
              <label className="field">Event type
                <input list="sandbox-event-types" value={eventType} onChange={(e) => setEventType(e.target.value)} />
                <datalist id="sandbox-event-types">{EVENT_TYPES.map((t) => <option key={t} value={t} />)}</datalist>
              </label>
              <label className="field">Founder id (optional, otherwise the first sandbox founder)<input value={founderId} onChange={(e) => setFounderId(e.target.value)} placeholder="fdr_..." /></label>
              <button type="button" className="primary" disabled={busy !== "" || !eventType.trim()} onClick={() => call("trigger", { type: eventType.trim(), founder_id: founderId.trim() })}>{busy === "trigger" ? "Sending..." : "Send event"}</button>
            </section>

            <section className="panel">
              <h2>Reset sandbox data</h2>
              <p className="error">This resets the sandbox data: the synthetic dataset is wiped and seeded again.</p>
              <label><input type="checkbox" checked={confirmReset} onChange={(e) => setConfirmReset(e.target.checked)} /> I understand the sandbox data will be reset.</label>
              <p>
                <button type="button" className="secondary" disabled={busy !== "" || !confirmReset} onClick={async () => { await call("reset"); setConfirmReset(false); }}>{busy === "reset" ? "Resetting..." : "Reset sandbox"}</button>
              </p>
            </section>
          </>
        );
      }}
    </FeatureFrame>
  );
}
