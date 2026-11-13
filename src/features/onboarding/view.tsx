"use client";

import { FeatureFrame, Split, postFeature } from "@/features/feature-frame";
import { useState } from "react";

type CheckItem = { id: string; label: string; state: "done" | "todo" | "waiting" | "unknown"; detail: string };
type FeatureCheck = { feature: string; label: string; status: string; required: string[]; missing: string[]; recommended: string[]; unrecognized: string[]; hint: string; warning: string; fix: { method: string; path: string } | null };
type Readiness = {
  founder_id: string;
  requirements: { available: true; data: Record<string, unknown> } | { available: false; reason: string };
  features: FeatureCheck[];
  matching: Record<string, unknown>;
  checklist: CheckItem[];
};
type Connected = {
  founder_id: string;
  mint: { founder_state: string; missing_fields: string[]; dropped_fields: string[]; account_state: string; company_requirements: { ready: boolean; missing: string[]; blocked: string[]; hint: string } | null } | null;
};
type FieldError = { code: string; field: string; problem?: string; allowed?: string[] };
type Saved = { ok: boolean; via?: string; pending_endpoint?: string | null; message?: string; errors?: FieldError[] };

// Option lists from the company-profile contract. The API takes the slug or the label.
const INDUSTRY = ["technology", "professional_services", "healthcare", "biotech_life_sciences", "fintech", "education", "consumer", "retail", "manufacturing", "industrial_logistics", "energy", "climate_sustainability", "media", "telecommunications", "real_estate", "construction", "transportation_mobility", "food_beverage", "hospitality_travel", "agriculture", "government_public_sector", "nonprofit_social_enterprise", "legal_services", "other"];
const SUB_CATEGORIES = ["saas", "enterprise_software", "ai_ml", "automation", "data_analytics", "cybersecurity", "cloud_infrastructure", "developer_tools", "e_commerce", "marketplace", "d2c", "retail_tech", "consumer_apps", "health_tech", "digital_health", "medtech", "biotech", "fintech", "payments", "insurtech", "wealthtech", "proptech", "legaltech", "hr_tech", "govtech", "edtech", "climate_tech", "clean_energy", "agritech", "food_tech", "manufacturing_tech", "industrial_iot", "supply_chain", "logistics", "mobility", "travel_tech", "hospitality", "media_content", "marketing_services", "consulting", "accounting_services", "legal_services", "professional_services", "climate", "consumer", "b2b_services", "social_impact", "non_dilutive_grants", "other"];
const STAGE = ["pre_seed", "seed", "series_a", "series_b", "growth", "profitable", "other"];

// Which fields are required comes from GET .../requirements (features[].required). This is only the fallback
// until that route answers: the fields that block investor matching and network.
const FALLBACK_REQUIRED = ["company_name", "industry", "company_stage"];
const FIELDS: { id: string; label: string; long?: boolean; placeholder?: string; options?: string[] }[] = [
  { id: "company_name", label: "Company name" },
  { id: "industry", label: "Industry", options: INDUSTRY },
  { id: "company_stage", label: "Stage", options: STAGE },
  { id: "city", label: "City" },
  { id: "province", label: "Province / state" },
  { id: "country", label: "Country" },
  { id: "website", label: "Website", placeholder: "https://" },
  { id: "summary", label: "One-paragraph summary", long: true },
  { id: "raise_amount", label: "Raise amount (whole number)", placeholder: "1500000" },
  { id: "raise_currency", label: "Raise currency", options: ["CAD", "USD"] },
  { id: "target_market", label: "Target market", long: true },
  { id: "business_model", label: "Business model", long: true },
  { id: "problem_statement", label: "Problem", long: true },
  { id: "solution", label: "Solution", long: true },
];

const MARK: Record<CheckItem["state"], string> = { done: "Done", todo: "To do", waiting: "In progress", unknown: "Unknown" };

export function OnboardingView({ email, company }: { email: string; company: string }) {
  const [step, setStep] = useState(1);
  const [pending, setPending] = useState("");
  const [connected, setConnected] = useState<Connected | null>(null);
  const [values, setValues] = useState<Record<string, string>>({ company_name: company, raise_currency: "CAD" });
  const [subs, setSubs] = useState<string[]>([]);
  const [saved, setSaved] = useState<Saved | null>(null);
  const fieldErrors = Object.fromEntries((saved?.errors ?? []).map((e) => [e.field.replace(/^company\./, ""), e]));
  const [ready, setReady] = useState<Readiness | null>(null);
  // field -> the features that require it, from the API when it answers, else the fallback.
  const requiredBy: Record<string, string[]> = {};
  if (ready?.features.length) for (const f of ready.features) for (const field of f.required) (requiredBy[field] ??= []).push(f.label);
  else for (const field of FALLBACK_REQUIRED) requiredBy[field] = ["investor matching", "network"];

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
      endpoints={["POST /founder-tokens", "PUT /cohorts/current/founders/{founder_id}/company (not deployed yet)", "GET /cohorts/current/founders/{founder_id}/requirements (not deployed yet)", "PATCH /cohorts/current/founders/{founder_id} (fallback)", "GET /cohorts/current/founders/{founder_id}/matching"]}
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
                      {connected.mint?.company_requirements && !connected.mint.company_requirements.ready
                        ? ` Company profile: blocked for ${connected.mint.company_requirements.blocked.join(", ")} until ${connected.mint.company_requirements.missing.join(", ")} are sent.`
                        : ""}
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
                  <p className="quiet">Matching, fit, network and intros read the founder&apos;s company profile. Fields marked * are required by at least one feature (hover for which): without them that feature answers 409 company_profile_incomplete. The rest are recommended: a feature works without them but is <em>degraded</em>. {ready?.features.length ? "Marks come from the requirements route." : "Marks are the fallback until the requirements route answers; check readiness to load the real list."} Values the founder or Narro already hold are never overwritten.</p>
                  <div className="form-grid">
                    {FIELDS.map((field) => (
                      <div className="field" key={field.id} style={field.long ? { gridColumn: "1 / -1" } : undefined}>
                        <label htmlFor={`co-${field.id}`} title={requiredBy[field.id] ? `Required by ${requiredBy[field.id].join(", ")}` : "Recommended or optional"}>{field.label}{requiredBy[field.id] ? " *" : ""}</label>
                        {field.options ? (
                          <select id={`co-${field.id}`} value={values[field.id] ?? ""} onChange={(e) => setValues({ ...values, [field.id]: e.target.value })}>
                            <option value="">Choose…</option>
                            {field.options.map((o) => <option key={o} value={o}>{o.replace(/_/g, " ")}</option>)}
                          </select>
                        ) : field.long ? (
                          <textarea id={`co-${field.id}`} rows={2} value={values[field.id] ?? ""} onChange={(e) => setValues({ ...values, [field.id]: e.target.value })} />
                        ) : (
                          <input id={`co-${field.id}`} value={values[field.id] ?? ""} placeholder={field.placeholder} onChange={(e) => setValues({ ...values, [field.id]: e.target.value })} />
                        )}
                        {fieldErrors[field.id] ? (
                          <span className="error">{fieldErrors[field.id].problem ?? fieldErrors[field.id].code}{fieldErrors[field.id].allowed?.length ? ` Allowed: ${fieldErrors[field.id].allowed!.join(", ")}.` : ""}</span>
                        ) : null}
                      </div>
                    ))}
                  </div>
                  <div className="field" style={{ marginTop: 10 }}>
                    <label htmlFor="co-sub_categories">Sub-categories (up to 10, finer than industry)</label>
                    <select id="co-sub_categories" multiple size={6} value={subs}
                      onChange={(e) => setSubs(Array.from(e.target.selectedOptions, (o) => o.value).slice(0, 10))}>
                      {SUB_CATEGORIES.map((o) => <option key={o} value={o}>{o.replace(/_/g, " ")}</option>)}
                    </select>
                    <span className="quiet">{subs.length}/10 chosen{subs.length ? `: ${subs.join(", ")}` : ""}</span>
                    {fieldErrors.sub_categories ? <span className="error">{fieldErrors.sub_categories.problem ?? fieldErrors.sub_categories.code}</span> : null}
                  </div>
                  {saved && !saved.ok ? (
                    <p className="error">{saved.message} Nothing was saved. Fix the fields marked above (company_profile_invalid lists every bad field at once).</p>
                  ) : saved ? (
                    <p className={saved.pending_endpoint ? "quiet" : "ok"}>
                      Saved with {saved.via}.{saved.pending_endpoint ? ` The company-profile endpoint is not available yet, so the deployed PATCH was used. (${saved.pending_endpoint})` : ""}
                    </p>
                  ) : null}
                  <div className="actions">
                    <button className="primary" type="button" disabled={Boolean(pending) || !values.company_name?.trim()} onClick={() => run<Saved>("company", { ...values, sub_categories: subs }, (d) => { setSaved(d); if (d.ok) setStep(3); }, report, fail)}>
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
                      {ready.features.some((f) => f.warning) ? (
                        <div className="warning-box" role="alert">
                          <strong>Heads up</strong>
                          <ul>{ready.features.filter((f) => f.warning).map((f) => <li key={f.feature}><strong>{f.label}:</strong> {f.warning}</li>)}</ul>
                        </div>
                      ) : null}
                      {ready.requirements.available ? (
                        <table className="table-card">
                          <thead><tr><th>Feature</th><th>Status</th><th>Required, missing</th><th>Recommended, missing</th><th>What to do</th></tr></thead>
                          <tbody>
                            {ready.features.map((f) => (
                              <tr key={f.feature}>
                                <td>{f.label}</td>
                                <td><span className="status-chip" data-open={f.status === "blocked" ? "true" : f.status === "ready" ? "false" : undefined}>{f.status}</span></td>
                                <td>{f.missing.join(", ") || "-"}</td>
                                <td className="quiet">{f.recommended.join(", ") || "-"}{f.unrecognized.length ? ` (not usable: ${f.unrecognized.join(", ")})` : ""}</td>
                                <td className="quiet">{f.warning ? <strong className="warning-text">{f.warning} </strong> : null}{f.hint}{f.fix ? ` ${f.fix.method} ${f.fix.path}` : ""}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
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
                      {ready.matching.synthetic ? <p className="quiet">Sandbox: matches are synthetic and instant once the company profile is complete. Until the company routes are deployed the sandbox still reads ready without it; live founders also go through queued, enriching and curating.</p> : null}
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
                <li>Company profile. Required (blocked without): company name, industry and stage for investor matching and network; plus target market for customer matching. Recommended (degraded without): city, country, province, summary, website, raise amount, sub-categories. Without city and country, matches may be few or none: location is 35% of the match score. The requirements route is the source of truth: read it, do not hard-code this list.</li>
                <li>In live, an email the founder verifies and, for public research, their opt-in. <code>next_step.action</code> says which: <code>verify_email</code>, <code>founder_consent</code>, <code>add_profile</code>.</li>
              </ul>
              <p className="quiet">A feature called before its fields are there answers <code>409 company_profile_incomplete</code> with the missing fields and the exact fix call. Then matches are prepared; listen for <code>matches.published</code> instead of polling.</p>
            </>
          }
        />
      )}
    </FeatureFrame>
  );
}
