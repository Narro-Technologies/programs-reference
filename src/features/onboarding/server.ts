/**
 * Founder onboarding: connect -> company profile -> readiness. Copy with view.tsx and app/api/onboarding/route.ts.
 *
 * Deployed today:
 *   POST /founder-tokens                                     connect; answers founder_state, missing_fields (and company_requirements once deployed)
 *   PATCH /cohorts/{id}/founders/{founder_id}                company block (fallback until the company routes ship)
 *   GET /cohorts/{id}/founders/{founder_id}/matching         matching state, next_step, account and enrichment
 *
 * Company-profile contract: final, NOT DEPLOYED YET (404 today). Kept behind CompanyApi below:
 *   PUT /cohorts/{id}/founders/{founder_id}/company           send the profile (company_name required)
 *   GET /cohorts/{id}/founders/{founder_id}/requirements      per feature ready / degraded / blocked, missing, hint, fix
 *   409 company_profile_incomplete                           a gated feature names the missing fields and the fix call
 *   400 company_profile_invalid                              every bad field, with the allowed values
 * When a company route 404s this screen says "not available yet" and falls back to the deployed calls. It never crashes.
 */
import {
  NarroError as ApiError,
  getFounderMatchingStatus,
  getFounderRequirements,
  notDeployed,
  replaceFounderCompany,
  updateFounderDetails,
} from "../../../narro";
import { NarroError } from "@/lib/narro";
import { asRecord, founderRecordId, live, liveToken, mintInfo } from "@/lib/portal";
import { dataMode } from "@/lib/store";
import type { Founder } from "@/lib/types";

/** CompanyProfileInput in the OpenAPI. Option fields take the slug or the label. */
export const COMPANY_FIELDS = [
  "company_name", "website", "industry", "company_stage", "city", "province", "country", "summary",
  "target_market", "business_model", "problem_statement", "solution", "competitive_advantages", "dba",
  "legal_structure", "company_size", "postal_code", "raise_currency",
] as const;
type CompanyField = (typeof COMPANY_FIELDS)[number];
type Company = Partial<Record<CompanyField, string>> & { raise_amount?: number; sub_categories?: string[] };

export type FieldError = { code: string; field: string; problem?: string; allowed?: string[] };
export type FeatureCheck = {
  feature: string; label: string; status: string; required: string[]; missing: string[]; recommended: string[]; unrecognized: string[]; hint: string; warning: string;
  fix: { method: string; path: string; body_example?: Record<string, string> } | null;
};

// ---- CompanyApi: the only place that knows the company routes may not be deployed yet ----------------------
type Maybe<T> = { available: true; data: T } | { available: false; reason: string };
const CompanyApi = {
  async replace(founderId: string, company: Company): Promise<Maybe<Record<string, unknown>>> {
    try {
      return { available: true, data: asRecord(await replaceFounderCompany({ founder_id: founderId, ...company })) };
    } catch (error) {
      if (notDeployed(error)) return { available: false, reason: "PUT /cohorts/current/founders/{founder_id}/company is not available yet (404)." };
      throw error;
    }
  },
  async requirements(founderId: string): Promise<Maybe<Record<string, unknown>>> {
    try {
      return { available: true, data: asRecord(await getFounderRequirements({ founder_id: founderId })) };
    } catch (error) {
      if (notDeployed(error)) return { available: false, reason: "GET /cohorts/current/founders/{founder_id}/requirements is not available yet (404)." };
      throw error;
    }
  },
};

const sent = globalThis as unknown as { __companySent?: Map<string, { at: string; fields: string[]; via: string; receipt: Record<string, unknown> }> };
const sentMap = () => (sent.__companySent ??= new Map());

export type CheckItem = { id: string; label: string; state: "done" | "todo" | "waiting" | "unknown"; detail: string };

function requireLive(): void {
  if (dataMode() !== "live") throw new NarroError(409, "sample_mode", "Onboarding talks to the Programs API. Set NARRO_PROGRAMS_API_KEY (a narro_pk_test_ key while you build) and restart.");
}

async function connect(founder: Founder) {
  requireLive();
  await live(() => liveToken(founder)); // mints once, then reuses the cached token until refresh_after
  const info = mintInfo(founder.email);
  const founderId = info?.founder_id || (await founderRecordId(founder));
  return { founder_id: founderId, mint: info };
}

async function saveCompany(founder: Founder, input: Record<string, unknown>) {
  requireLive();
  const company: Company = {};
  for (const field of COMPANY_FIELDS) {
    const value = typeof input[field] === "string" ? (input[field] as string).trim() : "";
    if (value) company[field] = value;
  }
  const amount = Number(String(input.raise_amount ?? "").replace(/[^0-9]/g, ""));
  if (amount > 0) company.raise_amount = amount;
  else delete company.raise_currency; // a currency alone means nothing
  const subs = Array.isArray(input.sub_categories) ? input.sub_categories.map(String).filter(Boolean).slice(0, 10) : [];
  if (subs.length) company.sub_categories = subs;
  if (!company.company_name) throw new NarroError(400, "missing_field", "The company name is required.");
  const founderId = await founderRecordId(founder);
  let via = "PUT /cohorts/current/founders/{founder_id}/company";
  let pendingReason: string | null = null;
  let receipt: Record<string, unknown>;
  try {
    const put = await CompanyApi.replace(founderId, company);
    if (put.available) receipt = put.data;
    else {
      pendingReason = put.reason;
      via = "PATCH /cohorts/current/founders/{founder_id}";
      receipt = asRecord(await updateFounderDetails({ founder_id: founderId, company }));
    }
  } catch (error) {
    // 400 company_profile_invalid (or any validation error with field errors): hand every bad field to the form.
    if (error instanceof ApiError && error.status === 400 && error.errors.length) {
      return { ok: false, code: error.code, message: error.message, errors: error.errors as FieldError[], request_id: error.requestId };
    }
    return live(() => Promise.reject(error));
  }
  sentMap().set(founder.email, { at: new Date().toISOString(), fields: Object.keys(company), via, receipt });
  return { ok: true, via, pending_endpoint: pendingReason, receipt, requirements: receipt.requirements ?? null };
}

async function readiness(founder: Founder) {
  requireLive();
  const founderId = await founderRecordId(founder);
  const info = mintInfo(founder.email);
  const requirements = await live(() => CompanyApi.requirements(founderId));
  const matching = asRecord(await live(() => getFounderMatchingStatus({ founder_id: founderId })));
  const company = sentMap().get(founder.email) ?? null;
  const features = requirements.available ? featureChecks(requirements.data) : [];
  return { founder_id: founderId, requirements, features, matching, checklist: checklist(info, company, matching, requirements.available ? requirements.data : null) };
}

function featureChecks(req: Record<string, unknown>): FeatureCheck[] {
  const list = (v: unknown) => (Array.isArray(v) ? v.map(String) : []);
  return (Array.isArray(req.features) ? req.features : []).map((raw) => {
    const f = asRecord(raw);
    const fix = asRecord(f.fix);
    return {
      feature: String(f.feature ?? ""), label: String(f.label ?? f.feature ?? ""), status: String(f.status ?? ""),
      required: list(f.required), missing: list(f.missing), recommended: list(f.recommended), unrecognized: list(f.unrecognized), hint: String(f.hint ?? ""), warning: String(f.warning ?? ""),
      fix: fix.method && fix.path ? { method: String(fix.method), path: String(fix.path), body_example: fix.body_example as Record<string, string> | undefined } : null,
    };
  });
}

/** The checklist. With the requirements route it is the API's answer; without it, derived from the mint and the matching status. */
function checklist(
  info: ReturnType<typeof mintInfo>,
  company: { fields: string[]; receipt: Record<string, unknown> } | null,
  matching: Record<string, unknown>,
  req: Record<string, unknown> | null,
): CheckItem[] {
  const next = asRecord(matching.next_step);
  const account = asRecord(matching.account);
  const enrichment = asRecord(matching.enrichment);
  const held = Array.isArray(company?.receipt.held) ? (company?.receipt.held as string[]) : [];
  const state = String(matching.state ?? "");
  const mintReq = info?.company_requirements ?? null;
  const reqMissing = req ? (Array.isArray(req.missing) ? req.missing.map(String) : []) : mintReq?.missing ?? null;
  return [
    {
      id: "connected",
      label: "Founder connected (POST /founder-tokens)",
      state: info ? "done" : "unknown",
      detail: info ? `founder_state ${info.founder_state || "?"}, account ${info.account_state || "?"}` : "Not minted by this server process yet.",
    },
    {
      id: "intake_fields",
      label: "Intake profile fields (missing_fields)",
      state: !info ? "unknown" : info.missing_fields.length ? "todo" : "done",
      detail: !info ? "Connect first." : info.missing_fields.length ? `Your intake policy still lacks: ${info.missing_fields.join(", ")}.` : "Nothing missing for your intake policy.",
    },
    {
      id: "company",
      label: "Company profile: required fields",
      state: reqMissing ? (reqMissing.length ? "todo" : held.length ? "waiting" : "done") : company ? "done" : "todo",
      detail: reqMissing
        ? reqMissing.length ? `Missing: ${reqMissing.join(", ")}. ${String(req?.hint ?? mintReq?.hint ?? "")}`.trim() : held.length ? `Held until the founder's Narro account exists: ${held.join(", ")}` : "Every required field is there."
        : company ? `Sent: ${company.fields.join(", ")} (requirements route not available yet, so this only knows what this server sent).` : "Send the company step.",
    },
    {
      id: "account",
      label: "Narro account set up (matching.account)",
      state: account.state === "ready" || account.core_ready === true ? "done" : account.state ? "waiting" : "unknown",
      detail: account.state ? `state ${String(account.state)}` : "Not reported (the sandbox omits it).",
    },
    {
      id: "enrichment",
      label: "Research and enrichment (matching.enrichment)",
      state: enrichment.status === "done" ? "done" : enrichment.status === "waiting_for_founder_consent" ? "todo" : enrichment.status ? "waiting" : "unknown",
      detail: enrichment.status ? `status ${String(enrichment.status)}` : "Not reported.",
    },
    {
      id: "matches",
      label: "Matches ready (matching status)",
      state: state === "ready" ? "done" : state === "failed" || state === "paused" ? "todo" : state ? "waiting" : "unknown",
      detail: `${String(matching.message ?? "")} ${next.action ? `Next: ${String(next.action)}${next.detail ? ` (${String(next.detail)})` : ""}.` : ""}`.trim() || "No matching status.",
    },
  ];
}

export async function runOnboarding(founder: Founder, action: string, input: Record<string, unknown>) {
  if (action === "connect") return connect(founder);
  if (action === "company") return saveCompany(founder, input);
  if (action === "readiness") return readiness(founder);
  throw new NarroError(400, "invalid_enum", "Choose an onboarding action: connect, company or readiness.");
}
