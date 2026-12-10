// narro.ts: the Narro Programs API client. Server-side only; no dependencies (Node 18+, Deno, Bun: any runtime with fetch).
import { randomUUID } from "node:crypto";
import { request as httpRequest } from "node:http";
import { request as httpsRequest } from "node:https";

const KEY_ENV = "NARRO_PROGRAMS_API_KEY";
const BASE_ENV = "NARRO_PROGRAMS_API_BASE_URL";
const BODY_DEFAULTS = { schema_version: "standard.v1" };
const TIMEOUT_MS = 30_000;
const MAX_ATTEMPTS = 5;
const FIX: Record<number, string> = { 400: "Fix the arguments (SETUP.md, Endpoints).", 401: `Check ${KEY_ENV} or the founder token.`, 402: "Finish Billing in the Partner Hub.", 403: "Not permitted for this key or founder (SETUP.md, Troubleshooting).", 404: "Check the id.", 409: "Read the current state, then retry.", 410: "This version is retired: update the base URL.", 422: "Refused as sent: see SETUP.md, Troubleshooting.", 429: "Wait Retry-After seconds.", 500: "Retry later; quote the request id.", 503: "Retry later." };

export type Args = Record<string, unknown>;
export type Opts = { founderToken?: string; idempotencyKey?: string; signingSecret?: string; signal?: AbortSignal };
type Spec = { q?: string[]; h?: Record<string, string>; fx?: Record<string, string>; set?: Args; mp?: 1; nb?: 1; retry?: 1 };

/** Every failure. `code` is specific in the sandbox and for founder-actionable cases; otherwise it is the category. Branch on `category` first. */
export class NarroError extends Error {
  code: string; fix: string | null; status: number; requestId: string | null; retryAfter: number | null;
  category: string | null = null; field: string | null = null; nextStep: { label?: string; href?: string } | string | null = null; body: unknown = null;
  /** company_profile_incomplete (409): the feature refused, the required fields it lacks, recommended ones, and the exact call that fixes it. */
  feature: string | null = null; missing: string[] = []; recommended: string[] = []; hint: string | null = null; docsUrl: string | null = null;
  fixCall: { method: string; path: string; body_example?: Record<string, string> } | null = null;
  /** company_profile_invalid (400) and other validation errors: every bad field, with the allowed values for option fields. */
  errors: { code: string; field: string; problem?: string; allowed?: string[] }[] = [];
  constructor(code: string, message: string, fix: string | null, status: number, requestId: string | null, retryAfter: number | null = null) {
    super(message);
    this.name = "NarroError"; this.code = code; this.fix = fix; this.status = status; this.requestId = requestId; this.retryAfter = retryAfter;
  }
}

/** True for a 404: an unknown id, or a route this deployment does not have (the front door answers a plain {"code":404,"message":...}). */
export function notDeployed(err: unknown): boolean {
  return err instanceof NarroError && err.status === 404;
}

function env(name: string): string {
  const v = process.env[name];
  if (!v) throw new NarroError("config_missing", `${name} is not set`, `Add ${name} to the server environment.`, 0, null);
  return v;
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function toError(res: Response, d: any): NarroError {
  const e = d && typeof d.error === "object" && d.error ? d.error : {};
  const code = String((typeof d?.error === "string" ? d.error : e.code) ?? d?.code ?? `http_${res.status}`);
  const ra = res.headers.get("retry-after") ?? d?.retry_after ?? d?.retryAfter ?? e.retryAfter;
  const retryAfter = ra == null || ra === "" || Number.isNaN(Number(ra)) ? null : Number(ra);
  const requestId = d?.request_id ?? d?.requestId ?? res.headers.get("X-Request-Id") ?? null;
  // The problem body (RFC 9457): next_step is { label, href } or a step id; field and detail appear in detailed environments.
  const next = d?.next_step ?? null;
  const nextLabel = typeof next === "string" ? next : next?.label ? `${next.label}${next.href ? ` (${next.href})` : ""}` : null;
  const err = new NarroError(code, String(e.message ?? d?.detail ?? d?.hint ?? d?.message ?? d?.title ?? res.statusText), d?.hint ?? nextLabel ?? FIX[res.status] ?? null, res.status, requestId, retryAfter);
  err.category = d?.category ?? null; err.field = d?.field ?? null; err.nextStep = next; err.body = d;
  err.feature = d?.feature ?? null; err.hint = d?.hint ?? null; err.docsUrl = d?.docs_url ?? null;
  err.missing = Array.isArray(d?.missing) ? d.missing.map(String) : []; err.recommended = Array.isArray(d?.recommended) ? d.recommended.map(String) : [];
  err.fixCall = d?.fix && typeof d.fix === "object" ? d.fix : null; err.errors = Array.isArray(d?.errors) ? d.errors : [];
  return err;
}

function rawRequest(url: string, method: string, headers: Record<string, string>, body?: string): Promise<{ status: number; headers: Headers; text: string }> {
  return new Promise((resolve, reject) => {
    const target = new URL(url);
    const req = (target.protocol === "http:" ? httpRequest : httpsRequest)(
      {
        protocol: target.protocol,
        hostname: target.hostname,
        port: target.port || undefined,
        path: `${target.pathname}${target.search}`,
        method,
        headers,
        timeout: TIMEOUT_MS,
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on("data", (chunk) => chunks.push(Buffer.from(chunk)));
        res.on("end", () => {
          const headerPairs: [string, string][] = [];
          for (const [key, value] of Object.entries(res.headers)) {
            if (value == null) continue;
            headerPairs.push([key, Array.isArray(value) ? value.join(", ") : value]);
          }
          resolve({ status: res.statusCode ?? 0, headers: new Headers(headerPairs), text: Buffer.concat(chunks).toString("utf8") });
        });
      },
    );
    req.on("error", reject);
    req.on("timeout", () => req.destroy(new Error("timeout")));
    if (body) req.write(body);
    req.end();
  });
}

/** Path params come from `a` by name, `s.q` names go to the query string, `s.h` names to headers, the rest is the JSON body. */
export async function call<T = any>(route: string, a: Args = {}, s: Spec = {}, o: Opts = {}): Promise<T> {
  const [method, template] = route.split(" ");
  const rest: Args = { ...a };
  const take = (n: string) => { const v = rest[n]; delete rest[n]; return v; };
  const path = template.replace(/\{(\w+)\}/g, (_m, n: string) => {
    const v = take(n) ?? s.fx?.[n];
    if (v == null) throw new NarroError("missing_argument", `${n} is required`, `Pass ${n}.`, 0, null);
    return encodeURIComponent(String(v));
  });
  const qs = new URLSearchParams();
  for (const n of s.q ?? []) { const v = take(n); if (v != null) qs.set(n, Array.isArray(v) ? v.join(",") : String(v)); }
  const headers: Record<string, string> = { Accept: "application/json" };
  headers.Authorization = `Bearer ${o.founderToken ?? env(KEY_ENV)}`;
  for (const [n, h] of Object.entries(s.h ?? {})) { const v = take(n); if (v != null) headers[h] = String(v); }
  let body: string | FormData | undefined;
  if (s.mp) {
    const { files = [], metadata = {} } = rest as { files?: Blob[]; metadata?: Args };
    body = new FormData();
    body.append("metadata", new Blob([JSON.stringify({ ...metadata, ...BODY_DEFAULTS, ...s.set })], { type: "application/json" }));
    for (const f of files) body.append("files", f);
  } else if (method !== "GET" && method !== "DELETE" && !s.nb) {
    body = JSON.stringify({ ...rest, ...BODY_DEFAULTS, ...s.set });
    headers["Content-Type"] = "application/json";
  }
  // Every write takes an Idempotency-Key: one per call, reused by its retries, so a retry never applies twice.
  if (body !== undefined || s.nb || method === "DELETE") headers["Idempotency-Key"] = o.idempotencyKey ?? randomUUID();
  // Retry only what cannot apply twice: reads, keyed or self-deduplicating writes; and 429 (refused before it ran).
  const safe = method === "GET" || Boolean(headers["Idempotency-Key"] || s.retry);
  const root = env(BASE_ENV);
  const url = `${root.replace(/\/+$/, "")}${path}${qs.toString() ? `?${qs}` : ""}`;
  for (let attempt = 1; ; attempt += 1) {
    let res: { status: number; headers: Headers; text: string };
    try {
      if (body instanceof FormData) {
        const fetched = await fetch(url, { method, headers, body, signal: o.signal ?? AbortSignal.timeout(TIMEOUT_MS), cache: "no-store" });
        res = { status: fetched.status, headers: fetched.headers, text: await fetched.text() };
      } else {
        res = await rawRequest(url, method, headers, body);
      }
    } catch (err) {
      if (safe && attempt < MAX_ATTEMPTS) { await sleep(Math.random() * Math.min(60_000, 1000 * 2 ** (attempt - 1))); continue; }
      throw new NarroError("network_error", String(err), `Check ${BASE_ENV} and the network, then retry.`, 0, null);
    }
    const text = res.text;
    let d: any = null;
    try { d = text ? JSON.parse(text) : null; } catch { d = { message: text.slice(0, 200) }; }
    if (res.status >= 200 && res.status < 300) {
      // The v2 envelope { ok, requestId, data, meta } answers its data.
      const v2 = d?.ok === true && "data" in d && Object.keys(d).every((k) => ["ok", "requestId", "data", "meta"].includes(k));
      return (v2 ? d.data : d) as T;
    }
    const err = toError({ status: res.status, headers: res.headers, statusText: "" } as Response, d);
    if (res.status === 429 && err.retryAfter != null && err.retryAfter > 0 && err.retryAfter <= 240 && attempt < 3) {
      await sleep(err.retryAfter * 1000);
      continue;
    }
    if ((res.status === 429 || (safe && res.status >= 500)) && attempt < MAX_ATTEMPTS && (err.retryAfter ?? 0) <= 60) {
      await sleep(err.retryAfter != null ? err.retryAfter * 1000 : Math.random() * Math.min(60_000, 1000 * 2 ** (attempt - 1)));
      continue;
    }
    throw err;
  }
}

/** A call with your key (or, where SETUP.md says "key or founder token", `{ founderToken }` in the options). */
const key = (route: string, s: Spec = {}) => <T = any>(a: Args = {}, o: Opts = {}) => call<T>(route, a, s, o);
/** A call for one founder: the founder token from createFounderToken is the first argument. */
const founder = (route: string, s: Spec = {}) => <T = any>(founderToken: string, a: Args = {}, o: Opts = {}) => call<T>(route, a, s, { ...o, founderToken });

/** Every item of a paged list: `for await (const x of paginate((cursor) => listIntros(token, { cursor })))`. */
export async function* paginate<T = any>(page: (cursor?: string) => Promise<any>): AsyncGenerator<T> {
  let cursor: string | undefined;
  do {
    const r = await page(cursor);
    for (const item of (r?.data ?? []) as T[]) yield item;
    cursor = r?.next_cursor ?? undefined;
  } while (cursor);
}

/** Run once after setup: answers the ping body when the key works, throws NarroError otherwise. */
export async function narroPing() {
  const r = await call<any>("GET /ping");
  if (r?.ok !== true) throw new NarroError("ping_failed", "Ping did not answer ok", `Check ${KEY_ENV} and ${BASE_ENV}.`, 0, null);
  return r;
}

// ---- Partner API v2 (release 2.0, /public/standard/v1). One export per operationId. ------------------------------
// Auth: the partner key (`key`) or a founder token (`founder`, first argument). Writes send an Idempotency-Key
// automatically. Body fields are the request schema of the operation (see the OpenAPI, components.schemas).
// `nb` marks a write with no request body. Reads of a list take `limit` and `cursor` (see `paginate`).

// Sign-in and keys
export const ping = key("GET /ping");
export const getOpenApiDocument = key("GET /openapi.json");
/** Mints a founder token (15 minutes; refresh at refresh_after). Creates the founder when new. Body: FounderTokenRequestInput. */
export const createFounderToken = key("POST /founder-tokens");
export const getAccount = founder("GET /me/account");
export const getKeyStatus = key("GET /partner/keys/{key_ref}/status");

// Sandbox controls (test key only)
export const resetSandbox = key("POST /sandbox:reset", { nb: 1 });
export const getSandboxWorkspace = key("GET /sandbox/workspace");
export const triggerSandboxEvent = key("POST /sandbox/events:trigger");
export const advanceSandboxIntro = key("POST /sandbox/intros/{id}:advance");

// Company profile and readiness
export const getMyCompany = founder("GET /me/company");
export const updateMyCompany = founder("PATCH /me/company");
export const getMyProfileReadiness = founder("GET /me/profile/readiness");
export const getMyRequirements = founder("GET /me/requirements");

// Documents and proposals
export const uploadDocument = founder("POST /me/documents", { mp: 1 });
export const createDocumentUpload = founder("POST /me/documents:upload-url");
export const completeDocumentUpload = founder("POST /me/documents/{id}:complete", { nb: 1 });
export const listDocuments = founder("GET /me/documents", { q: ["status", "limit", "cursor"] });
export const getDocument = founder("GET /me/documents/{id}");
export const deleteDocument = founder("DELETE /me/documents/{id}");
export const listDocumentProposals = founder("GET /me/documents/{id}/proposals", { q: ["limit", "cursor"] });
export const acceptDocumentProposal = founder("POST /me/proposals/{id}:accept", { nb: 1 });
export const declineDocumentProposal = founder("POST /me/proposals/{id}:decline", { nb: 1 });
export const acceptAllDocumentProposals = founder("POST /me/documents/{id}/proposals:accept-all", { nb: 1 });

// Rounds
export const listRounds = founder("GET /rounds", { q: ["founder_id"] });
export const startRound = founder("POST /rounds");
export const getRound = founder("GET /rounds/{id}");
export const changeRound = founder("PATCH /rounds/{id}", { h: { if_match: "If-Match" } });
export const activateRound = founder("POST /rounds/{id}:activate", { nb: 1 });
export const pauseRound = founder("POST /rounds/{id}:pause", { nb: 1 });
export const resumeRound = founder("POST /rounds/{id}:resume", { nb: 1 });
export const completeRound = founder("POST /rounds/{id}:complete", { nb: 1 });
export const makeMainRound = founder("POST /rounds/{id}:make-main", { nb: 1 });
export const endRound = founder("POST /rounds/{id}/end");
export const getRoundWorkspace = founder("GET /rounds/{id}/workspace");
export const updateRoundWorkspace = founder("PATCH /rounds/{id}/workspace", { h: { if_match: "If-Match" } });
export const listRoundInvestments = founder("GET /rounds/{id}/investments");
export const createRoundInvestment = founder("POST /rounds/{id}/investments");
export const updateRoundInvestment = founder("PATCH /rounds/{id}/investments/{iid}");
export const listRoundRequests = founder("GET /rounds/{id}/requests");
export const createRoundRequest = founder("POST /rounds/{id}/requests");
export const getRoundRequest = founder("GET /rounds/{id}/requests/{rid}");
export const getRoundPulse = founder("GET /rounds/{id}/pulse");

// Opportunities: grants and programs, services, pilots (the feed)
export const getOpportunitiesStatus = founder("GET /me/opportunities/status");
export const listOpportunities = founder("GET /me/opportunities", { q: ["kind", "state", "scope", "limit", "cursor"] });
export const getOpportunity = founder("GET /me/opportunities/{id}");
export const markOpportunitySeen = founder("POST /me/opportunities/{id}:seen", { nb: 1 });
export const dismissOpportunity = founder("POST /me/opportunities/{id}:dismiss");
// Grants and programs: the application
export const saveOpportunityApplication = founder("POST /me/opportunities/{id}/application");
export const submitOpportunityApplication = founder("POST /me/opportunities/{id}/application:submit");
export const withdrawOpportunityApplication = founder("POST /me/opportunities/{id}/application:withdraw", { nb: 1 });
// Pilots: the request on one opportunity
export const saveOpportunityPilotRequest = founder("POST /me/opportunities/{id}/pilot-request");
export const submitOpportunityPilotRequest = founder("POST /me/opportunities/{id}/pilot-request:submit");
export const withdrawOpportunityPilotRequest = founder("POST /me/opportunities/{id}/pilot-request:withdraw", { nb: 1 });
// Services: the request that closes a gap
export const requestOpportunityService = founder("POST /me/opportunities/{id}/service-request");

// Pilots (qualified and open) and the founder's pilot requests
export const listPilots = founder("GET /me/pilots", { q: ["scope", "limit", "cursor"] });
export const getPilot = founder("GET /me/pilots/{pilot_ref}");
export const startPilotRequest = founder("POST /me/pilots/{pilot_ref}/requests");
export const listPilotRequests = founder("GET /me/pilot-requests", { q: ["limit", "cursor"] });
export const getPilotRequest = founder("GET /me/pilot-requests/{id}");
export const updatePilotRequest = founder("PATCH /me/pilot-requests/{id}");
export const submitPilotRequest = founder("POST /me/pilot-requests/{id}:submit");
export const withdrawPilotRequest = founder("POST /me/pilot-requests/{id}:withdraw", { nb: 1 });

// Introduction pairs (at most two at a time, each with its reasoning)
export const getPairsStatus = founder("GET /me/pairs/status");
export const listPairs = founder("GET /me/pairs", { q: ["scope", "limit", "cursor"] });
export const getPair = founder("GET /me/pairs/{id}");
export const requestPairIntro = founder("POST /me/pairs/{id}/intros");

// Introductions and statuses
export const listIntros = founder("GET /me/intros", { q: ["limit", "cursor"] });
export const getIntro = founder("GET /me/intros/{id}");
export const withdrawIntro = founder("POST /me/intros/{id}:withdraw");
export const listStatuses = founder("GET /me/statuses");

// Webhooks (partner key)
export const listWebhooks = key("GET /webhooks", { q: ["limit", "cursor"] });
export const createWebhook = key("POST /webhooks");
export const deleteWebhook = key("DELETE /webhooks/{id}", { nb: 1 });
export const listWebhookEvents = key("GET /webhook-events", { q: ["limit", "cursor"] });
export const replayWebhookEvent = key("POST /webhook-events/{id}:replay", { nb: 1 });

// Introductions and statuses (continued): a founder asks for an introduction only on a match of an offered pair (match_ref from GET /me/pairs).
export const requestIntro = founder("POST /me/intros");
export const listPipeline = founder("GET /me/pipeline", { q: ["limit", "cursor"] });
export const updatePipelineItem = founder("PATCH /me/pipeline");
export const submitProfile = founder("POST /me/profile");
export const confirmAccountLink = founder("POST /me/account:confirm-link");

// Program administration with the partner key: cohort, roster, access codes, founder details, company forms
export const getCohort = key("GET /cohorts/{id}", { fx: { id: "current" } });
export const getCohortRequirements = key("GET /cohorts/{id}/requirements", { fx: { id: "current" } });
export const loadRoster = key("PUT /cohorts/{id}/roster", { fx: { id: "current" } });
export const issueCodes = key("POST /cohorts/{id}/codes:issue", { fx: { id: "current" } });
export const revokeCode = key("POST /codes/{id}:revoke", { nb: 1 });
export const updateFounderDetails = key("PATCH /cohorts/{id}/founders/{founder_id}", { fx: { id: "current" } });
export const getFounderCompany = key("GET /cohorts/{id}/founders/{founder_id}/company", { fx: { id: "current" } });
export const replaceFounderCompany = key("PUT /cohorts/{id}/founders/{founder_id}/company", { fx: { id: "current" } });
export const updateFounderCompany = key("PATCH /cohorts/{id}/founders/{founder_id}/company", { fx: { id: "current" } });
export const getFounderRequirements = key("GET /cohorts/{id}/founders/{founder_id}/requirements", { fx: { id: "current" } });
export const getFounderProfileReadiness = key("GET /cohorts/{id}/founders/{founder_id}/profile/readiness", { fx: { id: "current" } });
/** Files a document for a founder through the cohort form; same result as uploadDocument. Pass { files, metadata }. */
export const uploadFounderDocument = key("POST /cohorts/{id}/founders/{founder_id}/documents", { mp: 1, fx: { id: "current" } });
export const listProgramIntros = key("GET /intros", { q: ["status", "founder_id", "limit", "cursor"] });

// Billing reads (partner key, scope usage.read)
export const listIntroCharges = key("GET /billing/intro-charges", { q: ["limit", "cursor"] });
export const getCohortUsage = key("GET /cohorts/{id}/usage", { q: ["limit", "cursor"], fx: { id: "current" } });

// Intake: facts and documents for a program intake record (founder files go through uploadDocument)
export const submitIntake = key("POST /intake");
export const submitIntakeDocument = key("POST /intake/documents", { mp: 1 });
export const getIntake = key("GET /intake/{id}");

// Modules, materials and deliverables
export const listModules = key("GET /modules", { q: ["cohort_id", "limit", "cursor"] });
/** cohort_id is optional: the key's cohort. A taken ordinal answers 409 ordinal_taken with next_free_ordinal. */
export const createModule = key("POST /modules");
export const createCohortModule = key("POST /cohorts/{id}/modules", { fx: { id: "current" } });
export const deleteModule = key("DELETE /modules/{id}", { nb: 1 });
export const listModuleMaterials = key("GET /modules/{id}/materials", { q: ["limit", "cursor"] });
export const createModuleMaterial = key("POST /modules/{id}/materials");
export const listCohortDeliverables = key("GET /cohorts/{id}/deliverables", { q: ["module_id", "limit", "cursor"], fx: { id: "current" } });
export const listModuleDeliverables = founder("GET /modules/{id}/deliverables", { q: ["limit", "cursor"] });
export const submitDeliverable = founder("POST /modules/{id}/deliverables", { mp: 1 });
export const getDeliverable = founder("GET /deliverables/{id}");

// Records Narro keeps for a founder (founder token)
export const listDeepDives = founder("GET /deep-dives", { q: ["status", "from", "founder_id", "limit"] });
export const listPitches = founder("GET /pitches", { q: ["status", "from", "founder_id", "limit"] });
export const listScreenings = founder("GET /screenings", { q: ["status", "from", "founder_id", "limit"] });
export const listFounderMeetings = founder("GET /meetings", { q: ["status", "from", "founder_id", "limit"] });

// ---- Ask Narro (the 2026-11-14 guide, docs/partners/ASK_NARRO.md): the founder's personalised answers --------------
// Needs the founder token (a partner key alone gets 403 founder_token_required for an open question). `ref` is the founder's
// account ref (acc_..., from getAccount). A question ends as answered, failed (failure.next_step) or cancelled, never as an
// error page: a slow or failed answer is a state, not an HTTP error. Questions that would list investors are refused
// (410 investor_lists_removed): investors reach a founder only as pairs.
export type NarroAnswerState = "queued" | "working" | "answered" | "failed" | "cancelled";
/** QueryResult (200) or QueryJob (202). While queued or working only id, state, thread_id and retry_after_seconds are set. */
export type NarroAnswer = {
  id: string; state: NarroAnswerState | string; intent?: string; thread_id?: string; question?: string;
  answer_text?: string; answer?: { text: string; inference: boolean; refs: string[] }[];
  /** Why it failed and what to do next. */
  failure?: { code: "timed_out" | "unavailable" | "withheld" | "not_answerable" | "interrupted" | string; message: string; next_step: "retry" | "rephrase" | "complete_profile" | "contact_support" | string };
  /** company_profile_incomplete: the answer is general where the profile is missing; `missing` names the fields. */
  notice?: { code: string; message: string; missing?: string[] };
  regenerated_from?: string; retry_after_seconds?: number; created_at?: string; completed_at?: string;
};
export type NarroAnswerList = { data: NarroAnswer[]; next_cursor: string | null };
/** 200 with the answer within a few seconds, else 202 with the id: poll getQuery or wait for the query.completed webhook. text: up to 500 characters; thread_id: a follow-up. */
export const createQuery = founder("POST /founders/{ref}/queries");
/** 202 while queued or working (wait retry_after_seconds), 200 when answered, failed or cancelled. */
export const getQuery = founder("GET /founders/{ref}/queries/{query_ref}");
/** History, newest first. Optional thread_id, limit (1 to 100) and cursor. */
export const listQueries = founder("GET /founders/{ref}/queries", { q: ["thread_id", "limit", "cursor"] });
/** Stops a queued or working question: 200 cancelled. No body. */
export const cancelQuery = founder("POST /founders/{ref}/queries/{query_ref}:cancel", { nb: 1 });
/** Runs a failed or cancelled question again under the same id. No body. */
export const retryQuery = founder("POST /founders/{ref}/queries/{query_ref}:retry", { nb: 1 });
/** A new answer to the same question in the same conversation, under a new id (regenerated_from). No body. */
export const regenerateQuery = founder("POST /founders/{ref}/queries/{query_ref}:regenerate", { nb: 1 });
/** Structured questions (a match, the pipeline, a draft). Not for investor lists: those answer 410. */
export const queryFounder = founder("POST /founders/{ref}/query");
/** A thumb on an answer: { ref, id, rating: "up" | "down" }. */
export const queryFeedback = founder("POST /founders/{ref}/query/{id}/feedback");
export const createVoiceSession = founder("POST /founders/{ref}/voice-sessions");
export const askNarro = createQuery;
export const getNarroAnswer = getQuery;
export const listNarroAnswers = listQueries;
export const cancelNarroAnswer = cancelQuery;
export const retryNarroAnswer = retryQuery;
export const regenerateNarroAnswer = regenerateQuery;
export const feedbackNarroAnswer = queryFeedback;
/** Poll until the question is answered, failed or cancelled, waiting retry_after_seconds between polls. A client timeout loses nothing: call this again with the id. */
export async function waitForNarroAnswer(founderToken: string, ref: string, answer: NarroAnswer, o: { signal?: AbortSignal; onUpdate?: (a: NarroAnswer) => void } = {}): Promise<NarroAnswer> {
  let current = answer;
  while (current.state === "queued" || current.state === "working") {
    o.signal?.throwIfAborted();
    await sleep(Math.min(Math.max(current.retry_after_seconds ?? 3, 1), 10) * 1000);
    current = await getQuery<NarroAnswer>(founderToken, { ref, query_ref: answer.id });
    o.onUpdate?.(current);
  }
  return current;
}

// Left out on purpose, with the reason (docs/partners/PROGRAMS_API_V2.md, "Removed and deprecated"):
//  - customers (listCustomers, getCustomer, listCustomerTargets): removed, 410 customers_removed. Use listPilots.
//  - investor lists, research and network routes: removed, 410 investor_lists_removed. Use listPairs and getPair.
//  - getMatchingStatus, getFounderMatchingStatus, refreshFounderMatching: deprecated. Use getOpportunitiesStatus and getPairsStatus.
//  - events (listFounderEvents ... cancelRegistration) and createWidgetToken: closed products, 403 product_unavailable for every key.
//  - magic-link sign-in, redeemCode and the signed connector and investor reply links: hosted by Narro for the founder, connector or investor; a program does not call them.

/** Every item of a list: `for await (const x of paginate((cursor) => listPilots(token, { cursor })))`. */
export type V2Page<T> = { data: T[]; next_cursor: string | null };
