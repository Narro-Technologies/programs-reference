/**
 * Founder onboarding: connect -> company profile -> readiness. Copy with view.tsx and app/api/onboarding/route.ts.
 *
 * Deployed today:
 *   POST /founder-tokens                                  connect; answers founder_state and missing_fields
 *   PATCH /cohorts/{id}/founders/{founder_id}             company and profile details (partner key, founder_tokens.mint)
 *   GET /cohorts/{id}/founders/{founder_id}/matching      matching state, next_step, account and enrichment
 *
 * PENDING (announced, not deployed; 404 today). Kept behind PendingApi below so it is easy to find and swap:
 *   PUT /founders/{id}/company                            company profile write
 *   GET /founders/{id}/requirements                       what is still missing before matches, network, intros and fit work
 *   refusal code company_profile_incomplete               expected on feature calls while the company profile is incomplete
 * When a pending route 404s this screen says "not available yet" and falls back to the deployed calls. It never crashes.
 */
import { getFounderMatchingStatus, getFounderRequirements, notDeployed, putFounderCompany, updateFounderDetails } from "../../../narro";
import { NarroError } from "@/lib/narro";
import { asRecord, founderRecordId, live, liveToken, mintInfo } from "@/lib/portal";
import { dataMode } from "@/lib/store";
import type { Founder } from "@/lib/types";

/** The company fields Narro's own onboarding stores (FounderDetailsUpdateInput.company in the OpenAPI). */
export const COMPANY_FIELDS = [
  "company_name", "website", "industry", "company_stage", "city", "country", "summary",
  "problem_statement", "solution", "target_market", "business_model", "company_size",
] as const;
type CompanyField = (typeof COMPANY_FIELDS)[number];
type Company = Partial<Record<CompanyField, string>>;

// ---- PendingApi: the only place that knows about the undeployed endpoints ------------------------------------
type Pending<T> = { available: true; data: T } | { available: false; reason: string };
const PendingApi = {
  async saveCompany(founderId: string, company: Company): Promise<Pending<Record<string, unknown>>> {
    try {
      return { available: true, data: asRecord(await putFounderCompany({ id: founderId, ...company })) };
    } catch (error) {
      if (notDeployed(error)) return { available: false, reason: "PUT /founders/{id}/company is not available yet (404)." };
      throw error;
    }
  },
  async requirements(founderId: string): Promise<Pending<Record<string, unknown>>> {
    try {
      return { available: true, data: asRecord(await getFounderRequirements({ id: founderId })) };
    } catch (error) {
      if (notDeployed(error)) return { available: false, reason: "GET /founders/{id}/requirements is not available yet (404)." };
      throw error;
    }
  },
};

// What this server sent, so the checklist can say "company profile sent". The API has no read-back for company fields.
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
  if (!Object.keys(company).length) throw new NarroError(400, "missing_field", "Fill in at least the company name.");
  const founderId = await founderRecordId(founder);
  const pending = await live(() => PendingApi.saveCompany(founderId, company));
  let via = "PUT /founders/{id}/company";
  let receipt: Record<string, unknown>;
  if (pending.available) receipt = pending.data;
  else {
    via = "PATCH /cohorts/current/founders/{founder_id}";
    receipt = asRecord(await live(() => updateFounderDetails({ founder_id: founderId, company })));
  }
  sentMap().set(founder.email, { at: new Date().toISOString(), fields: Object.keys(company), via, receipt });
  return { via, pending_endpoint: pending.available ? null : pending.reason, receipt };
}

async function readiness(founder: Founder) {
  requireLive();
  const founderId = await founderRecordId(founder);
  const info = mintInfo(founder.email);
  const requirements = await live(() => PendingApi.requirements(founderId));
  const matching = asRecord(await live(() => getFounderMatchingStatus({ founder_id: founderId })));
  const company = sentMap().get(founder.email) ?? null;
  return { founder_id: founderId, requirements, matching, checklist: checklist(info, company, matching) };
}

/** The derived checklist, used until GET /founders/{id}/requirements exists. Every item names the call it comes from. */
function checklist(
  info: ReturnType<typeof mintInfo>,
  company: { fields: string[]; receipt: Record<string, unknown> } | null,
  matching: Record<string, unknown>,
): CheckItem[] {
  const next = asRecord(matching.next_step);
  const account = asRecord(matching.account);
  const enrichment = asRecord(matching.enrichment);
  const held = Array.isArray(company?.receipt.held) ? (company?.receipt.held as string[]) : [];
  const state = String(matching.state ?? "");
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
      detail: !info ? "Connect first." : info.missing_fields.length ? `Narro still lacks: ${info.missing_fields.join(", ")}. Send them in profile on the next POST /founder-tokens.` : "Nothing missing for your intake policy.",
    },
    {
      id: "company",
      label: "Company profile sent",
      state: company ? (held.length ? "waiting" : "done") : "todo",
      detail: company ? (held.length ? `Held until the founder's Narro account exists: ${held.join(", ")}` : `Sent: ${company.fields.join(", ")}`) : "Send the company step. The API has no read-back, so this only knows what this server sent.",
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
      label: "Matches ready: investors, fit, network and intros work",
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
