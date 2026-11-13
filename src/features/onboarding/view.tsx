"use client";

import { FeatureFrame, Split, postFeature } from "@/features/feature-frame";
import { useState } from "react";

type CheckItem = { id: string; label: string; state: "done" | "todo" | "waiting" | "unknown"; detail: string };
type Readiness = {
  founder_id: string;
  requirements: { available: true; data: Record<string, unknown> } | { available: false; reason: string };
  matching: Record<string, unknown>;
  checklist: CheckItem[];
};
type Connected = { founder_id: string; mint: { founder_state: string; missing_fields: string[]; dropped_fields: string[]; account_state: string } | null };

const FIELDS: { id: string; label: string; long?: boolean; placeholder?: string }[] = [
  { id: "company_name", label: "Company name" },
  { id: "website", label: "Website", placeholder: "https://" },
  { id: "industry", label: "Industry" },
  { id: "company_stage", label: "Stage", placeholder: "idea, pre_seed, seed, series_a, later" },
  { id: "city", label: "City" },
  { id: "country", label: "Country" },
  { id: "summary", label: "One-paragraph summary", long: true },
  { id: "problem_statement", label: "Problem", long: true },
  { id: "solution", label: "Solution", long: true },
  { id: "target_market", label: "Target market", long: true },
  { id: "business_model", label: "Business model", long: true },
];

const MARK: Record<CheckItem["state"], string> = { done: "Done", todo: "To do", waiting: "In progress", unknown: "Unknown" };

export function OnboardingView({ email, company }: { email: string; company: string }) {
  const [step, setStep] = useState(1);
  const [pending, setPending] = useState("");
  const [connected, setConnected] = useState<Connected | null>(null);
  const [values, setValues] = useState<Record<string, string>>({ company_name: company });
  const [saved, setSaved] = useState<{ via: string; pending_endpoint: string | null } | null>(null);
  const [ready, setReady] = useState<Readiness | null>(null);

  function run<T>(action: string, extra: Record<string, unknown>, done: (data: T) => void, report: (d: unknown) => void, fail: (e: unknown) => void) {
    setPending(action);
    postFeature("/api/onboarding", action, extra)
      .then((data) => { report(data); done(data as T); })
      .catch(fail)
      .finally(() => setPending(""));
  }

  return (
    <FeatureFrame
      kicker="Onboarding"
      title="Connect a founder, send the company, check readiness"
      lede={`The order every integration follows for ${email}: connect (founder token), company profile, then readiness. Matches, investor fit, network and intros only have something to say once readiness is green.`}
      files={["src/features/onboarding/server.ts", "src/features/onboarding/view.tsx", "src/app/api/onboarding/route.ts"]}
      endpoints={["POST /founder-tokens", "PATCH /cohorts/current/founders/{founder_id}", "GET /cohorts/current/founders/{founder_id}/matching", "PUT /founders/{id}/company (pending)", "GET /founders/{id}/requirements (pending)"]}
    >
      {(report, fail) => (
        <Split
          main={
            <>
              <ol className="onboarding-steps">
                {["Connect", "Company profile", "Readiness"].map((label, index) => (
                  <li key={label} data-active={step === index + 1}>
                    <button type="button" className="link-button" onClick={() => setStep(index + 1)}>{index + 1}. {label}</button>
                  </li>
                ))}
              </ol>

              {step === 1 ? (
                <>
                  <h2>1. Connect the founder</h2>
                  <p className="quiet">Your server sends POST /founder-tokens with the program email and the consent the founder accepted on your platform. In enroll mode an unknown email is added to the roster. The answer says whether the founder is new and which intake fields Narro still lacks.</p>
                  {connected ? (
                    <div className="ok">
                      Connected as {connected.founder_id}. State {connected.mint?.founder_state || "?"}.
                      {connected.mint?.missing_fields.length ? ` Still missing: ${connected.mint.missing_fields.join(", ")}.` : " No intake fields missing."}
                      {connected.mint?.dropped_fields.length ? ` Not stored: ${connected.mint.dropped_fields.join(", ")}.` : ""}
                    </div>
                  ) : null}
                  <div className="actions">
                    <button className="primary" type="button" disabled={Boolean(pending)} onClick={() => run<Connected>("connect", {}, (d) => { setConnected(d); setStep(2); }, report, fail)}>
                      {pending === "connect" ? "Connecting…" : "Connect"}
                    </button>
                  </div>
                </>
              ) : null}

              {step === 2 ? (
                <>
                  <h2>2. Company profile</h2>
                  <p className="quiet">Matching, fit and network read the founder&apos;s company. Send what you know; every field is optional and values the founder or Narro already hold are not overwritten.</p>
                  <div className="form-grid">
                    {FIELDS.map((field) => (
                      <div className="field" key={field.id} style={field.long ? { gridColumn: "1 / -1" } : undefined}>
                        <label htmlFor={`co-${field.id}`}>{field.label}</label>
                        {field.long ? (
                          <textarea id={`co-${field.id}`} rows={2} value={values[field.id] ?? ""} onChange={(e) => setValues({ ...values, [field.id]: e.target.value })} />
                        ) : (
                          <input id={`co-${field.id}`} value={values[field.id] ?? ""} placeholder={field.placeholder} onChange={(e) => setValues({ ...values, [field.id]: e.target.value })} />
                        )}
                      </div>
                    ))}
                  </div>
                  {saved ? (
                    <p className={saved.pending_endpoint ? "quiet" : "ok"}>
                      Saved with {saved.via}.{saved.pending_endpoint ? ` The company-profile endpoint is not available yet, so the deployed PATCH was used. (${saved.pending_endpoint})` : ""}
                    </p>
                  ) : null}
                  <div className="actions">
                    <button className="primary" type="button" disabled={Boolean(pending) || !values.company_name?.trim()} onClick={() => run<{ via: string; pending_endpoint: string | null }>("company", values, (d) => { setSaved(d); setStep(3); }, report, fail)}>
                      {pending === "company" ? "Saving…" : "Save company"}
                    </button>
                  </div>
                </>
              ) : null}

              {step === 3 ? (
                <>
                  <h2>3. Readiness</h2>
                  <p className="quiet">What still has to happen before the features return useful data.</p>
                  {ready ? (
                    <>
                      {ready.requirements.available ? (
                        <details className="panel response" open>
                          <summary>GET /founders/{"{id}"}/requirements</summary>
                          <pre>{JSON.stringify(ready.requirements.data, null, 2)}</pre>
                        </details>
                      ) : (
                        <p className="quiet"><strong>Requirements endpoint: not available yet.</strong> {ready.requirements.reason} The checklist below is derived from the founder token answer and the matching status.</p>
                      )}
                      <ul className="checklist">
                        {ready.checklist.map((item) => (
                          <li key={item.id} data-state={item.state}>
                            <span className="status-chip" data-open={item.state === "done" ? undefined : "true"}>{MARK[item.state]}</span>
                            <span><strong>{item.label}</strong><br /><span className="quiet">{item.detail}</span></span>
                          </li>
                        ))}
                      </ul>
                      {ready.matching.synthetic ? <p className="quiet">Sandbox: matching is synthetic and instant, so this reads ready even for a founder with no company data. Live founders go through queued, enriching and curating first.</p> : null}
                    </>
                  ) : <p className="quiet">Check readiness to load the checklist.</p>}
                  <div className="actions">
                    <button className="primary" type="button" disabled={Boolean(pending)} onClick={() => run<Readiness>("readiness", {}, setReady, report, fail)}>
                      {pending === "readiness" ? "Checking…" : ready ? "Check again" : "Check readiness"}
                    </button>
                  </div>
                </>
              ) : null}
            </>
          }
          side={
            <>
              <h2>What a founder must provide</h2>
              <ul className="quiet">
                <li>Program email and consent (or terms evidence): without them no founder token, so nothing works.</li>
                <li>The intake fields your program&apos;s policy asks for: listed in <code>missing_fields</code> on every mint.</li>
                <li>Company details: name, website, industry, stage, location and a summary give matching and fit something to read.</li>
                <li>In live, an email the founder verifies and, for public research, their opt-in. <code>next_step.action</code> says which: <code>verify_email</code>, <code>founder_consent</code>, <code>add_profile</code>.</li>
              </ul>
              <p className="quiet">Until matches are ready, investor lists can be empty and fit, network and intros have nothing to work on. Listen for <code>matches.published</code> instead of polling.</p>
            </>
          }
        />
      )}
    </FeatureFrame>
  );
}
